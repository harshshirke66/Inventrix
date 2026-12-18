import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { callAiMisplaced } from "@/lib/misplaced-service";

async function buildHeatmapPayload(
  orgId: string,
  missingCase: {
    id: string;
    warehouseId: string;
    productId: string;
    expectedLocationId: string;
    checkedLocationIds: string[];
  },
  currentLockerId?: string
) {
  const [lockers, products, transactions, edges] = await Promise.all([
    prisma.storageLocation.findMany({
      where: { warehouseId: missingCase.warehouseId },
      orderBy: { code: "asc" },
      include: {
        zone: { select: { name: true, code: true } },
        inventory: { select: { productId: true } },
      },
    }),
    prisma.product.findMany({
      where: { orgId },
      select: { id: true, name: true, brand: true, categoryId: true, barcode: true },
    }),
    prisma.inventoryTransaction.findMany({
      where: { warehouseId: missingCase.warehouseId },
      orderBy: { createdAt: "desc" },
      take: 400,
      include: {
        performedBy: { select: { id: true, name: true } },
      },
    }),
    prisma.confusionEdge.findMany({
      where: { orgId },
      select: { productAId: true, productBId: true, weight: true },
    }),
  ]);

  const payload = {
    missing_sku_id: missingCase.productId,
    expected_locker_id: missingCase.expectedLocationId,
    checked_locker_ids: missingCase.checkedLocationIds,
    current_locker_id: currentLockerId ?? missingCase.expectedLocationId,
    lockers: lockers.map((l, idx) => ({
      locker_id: l.id,
      code: l.code,
      row: l.row ?? Math.floor(idx / 10),
      col: l.col ?? idx % 10,
      zone: l.zone?.code ?? "A",
      assigned_sku_id: l.assignedProductId,
      held_sku_ids: l.inventory.map((i) => i.productId),
      unverified_count: l.unverifiedCount,
      last_audited_at: l.lastAuditedAt?.toISOString() ?? null,
    })),
    skus: products.map((p) => ({
      sku_id: p.id,
      name: p.name,
      brand: p.brand ?? "",
      category: p.categoryId ?? "",
      barcode: p.barcode ?? "",
    })),
    transactions: transactions
      .filter((t) => t.toLocationId || t.fromLocationId)
      .map((t) => ({
        timestamp: t.createdAt.toISOString(),
        worker_id: t.performedById ?? "W-0",
        worker_name: t.performedBy?.name ?? "Worker",
        action: t.type,
        sku_id: t.productId,
        locker_id: (t.toLocationId ?? t.fromLocationId)!,
      })),
    confusion_edges: edges.map((e) => ({
      sku_a: e.productAId,
      sku_b: e.productBId,
      weight: e.weight,
    })),
  };

  return callAiMisplaced<Record<string, unknown>>("/misplaced/heatmap", payload);
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const { id } = await context.params;
    const url = new URL(request.url);
    const currentLockerId = url.searchParams.get("currentLockerId") ?? undefined;

    const missingCase = await prisma.missingCase.findFirst({
      where: { id, orgId: session.orgId },
    });
    if (!missingCase) {
      return apiError("Missing case not found", 404);
    }

    const heatmap = await buildHeatmapPayload(session.orgId, missingCase, currentLockerId);
    return apiSuccess({ case: missingCase, heatmap });
  } catch (error) {
    return handleApiError(error);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CHECK_EMPTY"),
    lockerId: z.string().min(1),
  }),
  z.object({
    action: z.literal("RESET_CHECKS"),
  }),
  z.object({
    action: z.literal("CONFIRM_FOUND"),
    lockerId: z.string().min(1),
    quantity: z.number().int().min(1).max(500).default(1),
  }),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const { id } = await context.params;
    const body = actionSchema.parse(await request.json());

    const missingCase = await prisma.missingCase.findFirst({
      where: { id, orgId: session.orgId },
    });
    if (!missingCase) {
      return apiError("Missing case not found", 404);
    }

    if (body.action === "RESET_CHECKS") {
      const updated = await prisma.missingCase.update({
        where: { id },
        data: { checkedLocationIds: [] },
      });
      const heatmap = await buildHeatmapPayload(session.orgId, updated);
      return apiSuccess({ case: updated, heatmap });
    }

    if (body.action === "CHECK_EMPTY") {
      const nextChecked = Array.from(
        new Set([...missingCase.checkedLocationIds, body.lockerId])
      );
      const updated = await prisma.missingCase.update({
        where: { id },
        data: {
          checkedLocationIds: nextChecked,
          status: missingCase.status === "OPEN" ? "IN_PROGRESS" : missingCase.status,
        },
      });
      const heatmap = await buildHeatmapPayload(session.orgId, updated, body.lockerId);
      return apiSuccess({ case: updated, heatmap });
    }

    // CONFIRM_FOUND: resolve case, log transfer back to expected locker, strengthen confusion edge
    const foundLocker = await prisma.storageLocation.findUnique({
      where: { id: body.lockerId },
      select: { id: true, assignedProductId: true },
    });

    const resolved = await prisma.$transaction(async (tx) => {
      const updated = await tx.missingCase.update({
        where: { id },
        data: {
          status: "RESOLVED",
          foundLocationId: body.lockerId,
          resolvedById: session.sub,
          resolvedAt: new Date(),
        },
      });

      await tx.inventoryTransaction.create({
        data: {
          operationId: `resolve-${randomUUID()}`,
          productId: missingCase.productId,
          warehouseId: missingCase.warehouseId,
          fromLocationId: body.lockerId,
          toLocationId: missingCase.expectedLocationId,
          type: "TRANSFER",
          quantity: body.quantity,
          previousQty: 0,
          newQty: body.quantity,
          performedById: session.sub,
          reason: `Resolved MissingCase ${id}`,
        },
      });

      // Strengthen confusion edge if found locker belongs to a different assigned SKU
      if (
        foundLocker?.assignedProductId &&
        foundLocker.assignedProductId !== missingCase.productId
      ) {
        const pair = [missingCase.productId, foundLocker.assignedProductId].sort();
        const a = pair[0]!;
        const b = pair[1]!;
        await tx.confusionEdge.upsert({
          where: { orgId_productAId_productBId: { orgId: session.orgId, productAId: a, productBId: b } },
          update: { weight: { increment: 0.5 } },
          create: { orgId: session.orgId, productAId: a, productBId: b, weight: 1.5 },
        });
      }

      return updated;
    });

    return apiSuccess({ case: resolved });
  } catch (error) {
    return handleApiError(error);
  }
}
