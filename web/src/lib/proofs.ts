import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { JsonRpcProvider, parseUnits, Wallet } from "ethers";
import { prisma } from "@/lib/db";

/**
 * Tamper-evident records. Each step of an order is snapshotted and hashed together with the
 * hash before it, and the hash alone is written to a public blockchain. No name, price or
 * conversation ever leaves the database.
 */
export const PROOF_KINDS = {
  order: "Order placed",
  dispatch: "Goods dispatched",
  call: "Follow-up call",
  receipt: "Goods received",
} as const;
export type ProofKind = keyof typeof PROOF_KINDS;

const rpcUrl = () => process.env.CHAIN_RPC_URL || "https://rpc-amoy.polygon.technology";
export const explorerUrl = (tx: string) =>
  `${process.env.CHAIN_EXPLORER_URL || "https://amoy.polygonscan.com"}/tx/${tx}`;

/** JSON with keys in a fixed order, so the same facts always give the same hash. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export const hashProof = (proof: {
  orderId: string;
  kind: string;
  ref: string | null;
  data: unknown;
  prevHash: string | null;
}) =>
  createHash("sha256")
    .update(
      canonical({
        orderId: proof.orderId,
        kind: proof.kind,
        ref: proof.ref,
        data: proof.data,
        prevHash: proof.prevHash,
      })
    )
    .digest("hex");

/** The facts of one step as the database holds them now. */
async function snapshot(orderId: string, kind: ProofKind, ref: string | null) {
  if (kind === "call") {
    const call = await prisma.orderCall.findFirst({ where: { id: ref ?? "", orderId } });
    return call ? { transcript: call.transcript } : null;
  }
  const order = await prisma.purchaseOrder.findUnique({
    where: { id: orderId },
    include: {
      supplier: { select: { name: true } },
      items: { include: { product: { select: { sku: true } } }, orderBy: { id: "asc" } },
    },
  });
  if (!order) return null;
  return {
    poNumber: order.poNumber,
    vendor: order.supplier.name,
    ...(kind === "order" ? { deadline: order.deadlineAt?.toISOString().slice(0, 10) } : {}),
    items: order.items.map((i) => ({
      sku: i.product.sku,
      quantity: kind === "dispatch" ? i.dispatchedQty : i.quantity,
      unitPrice: Number(i.unitPrice),
    })),
  };
}

/** Writes a hash into a transaction the wallet sends to itself. Null when not set up. */
async function anchor(hash: string) {
  const key = process.env.CHAIN_PRIVATE_KEY;
  if (!key) return null;
  try {
    const provider = new JsonRpcProvider(rpcUrl());
    const wallet = new Wallet(key, provider);
    const sent = await Promise.race([
      wallet.sendTransaction({
        to: wallet.address,
        data: `0x${hash}`,
        // Polygon's testnet refuses tips under 25 gwei.
        maxPriorityFeePerGas: parseUnits("30", "gwei"),
        maxFeePerGas: parseUnits("60", "gwei"),
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("The chain did not answer in time")), 15_000)
      ),
    ]);
    return sent.hash;
  } catch (error) {
    console.error("Anchoring failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Records one step. A failure is logged and never undoes the step itself. */
export async function recordProof(orderId: string, kind: ProofKind, ref: string | null = null) {
  try {
    const data = await snapshot(orderId, kind, ref);
    if (!data) return;
    const last = await prisma.proof.findFirst({
      where: { orderId },
      orderBy: { createdAt: "desc" },
      select: { hash: true },
    });
    const proof = { orderId, kind, ref, data, prevHash: last?.hash ?? null };
    const hash = hashProof(proof);
    await prisma.proof.create({
      data: {
        ...proof,
        data: data as Prisma.InputJsonValue,
        hash,
        txHash: await anchor(hash),
      },
    });
  } catch (error) {
    console.error("Proof not recorded:", error instanceof Error ? error.message : error);
  }
}

export type ChainState = "confirmed" | "pending" | "mismatch" | "unreachable" | "none";

async function chainState(txHash: string | null, hash: string): Promise<ChainState> {
  if (!txHash) return "none";
  try {
    const tx = await new JsonRpcProvider(rpcUrl()).getTransaction(txHash);
    if (!tx) return "pending";
    if (tx.data !== `0x${hash}`) return "mismatch";
    return tx.blockNumber ? "confirmed" : "pending";
  } catch {
    return "unreachable";
  }
}

/** Checks every record of an order against itself, the chain and the data as it is today. */
export async function verifyOrder(orderId: string) {
  const proofs = await prisma.proof.findMany({
    where: { orderId },
    orderBy: { createdAt: "asc" },
  });
  // Only the newest record of a step has to match today's data: older ones were superseded.
  const newest = new Map(proofs.map((p) => [`${p.kind}:${p.ref}`, p.id]));
  return Promise.all(
    proofs.map(async (p, index) => {
      const intact =
        hashProof(p) === p.hash && (index === 0 || p.prevHash === proofs[index - 1]!.hash);
      const current = newest.get(`${p.kind}:${p.ref}`) === p.id;
      const unchanged =
        !current ||
        canonical(await snapshot(orderId, p.kind as ProofKind, p.ref)) === canonical(p.data);
      const chain = await chainState(p.txHash, p.hash);
      return {
        kind: p.kind as ProofKind,
        createdAt: p.createdAt,
        hash: p.hash,
        txHash: p.txHash,
        chain,
        tampered: !intact || !unchanged || chain === "mismatch",
      };
    })
  );
}
