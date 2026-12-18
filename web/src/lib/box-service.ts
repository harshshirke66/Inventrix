import type { Prisma } from "@prisma/client";

/** Most labels one stock entry can make; the same limit as one print run. */
export const MAX_BOXES = 500;

/** Quantity in each packet: full packets, then whatever is left in the last one. */
export function splitIntoBoxes(quantity: number, packSize: number): number[] {
  const full = Math.floor(quantity / packSize);
  const rest = quantity - full * packSize;
  return [...Array<number>(full).fill(packSize), ...(rest ? [rest] : [])];
}

/** Gives every arriving packet its own code, numbered on from the product's last one. */
export async function createBoxes(
  tx: Prisma.TransactionClient,
  input: { productId: string; sku: string; locationId: string; contents: number[] }
) {
  // Two arrivals of the same product must not hand out the same numbers.
  await tx.$queryRaw`SELECT id FROM products WHERE id = ${input.productId} FOR UPDATE`;
  const last = await tx.stockBox.aggregate({
    where: { productId: input.productId },
    _max: { seq: true },
  });
  const boxes = input.contents.map((quantity, i) => {
    const seq = (last._max.seq ?? 0) + i + 1;
    return {
      productId: input.productId,
      locationId: input.locationId,
      seq,
      code: `${input.sku}-${String(seq).padStart(4, "0")}`,
      quantity,
    };
  });
  await tx.stockBox.createMany({ data: boxes });
  return boxes.map(({ code, quantity }) => ({ code, quantity }));
}

function boxesAt(tx: Prisma.TransactionClient, productId: string, locationId: string) {
  return tx.stockBox.findMany({
    where: { productId, locationId, removedAt: null },
    orderBy: { seq: "asc" },
  });
}

/** Moves whole packets, oldest first, along with stock moved by quantity. */
export async function moveBoxes(
  tx: Prisma.TransactionClient,
  productId: string,
  fromLocationId: string,
  toLocationId: string,
  quantity: number
) {
  let left = quantity;
  const ids: string[] = [];
  for (const box of await boxesAt(tx, productId, fromLocationId)) {
    if (box.quantity > left) continue;
    left -= box.quantity;
    ids.push(box.id);
  }
  if (ids.length) {
    await tx.stockBox.updateMany({ where: { id: { in: ids } }, data: { locationId: toLocationId } });
  }
}

/**
 * Keeps packets from claiming more than the bin holds after stock leaves it. Without a scan
 * there is no telling which one went, so the oldest is taken to have gone first.
 */
export async function trimBoxes(
  tx: Prisma.TransactionClient,
  productId: string,
  locationId: string,
  stockLeft: number
) {
  const boxes = await boxesAt(tx, productId, locationId);
  let excess = boxes.reduce((sum, box) => sum + box.quantity, 0) - stockLeft;
  for (const box of boxes) {
    if (excess <= 0) break;
    const taken = Math.min(excess, box.quantity);
    excess -= taken;
    await tx.stockBox.update({
      where: { id: box.id },
      data:
        taken === box.quantity
          ? { removedAt: new Date() }
          : { quantity: box.quantity - taken },
    });
  }
}
