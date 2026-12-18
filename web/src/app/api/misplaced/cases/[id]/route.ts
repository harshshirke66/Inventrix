import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { applyStockOperation, InventoryError } from "@/lib/inventory-service";
import { rankBins } from "@/lib/misplaced-score";
import { layoutFromRacks, type WarehouseLayout } from "@/lib/warehouse-layout";

type Context = { params: Promise<{ id: string }> };

const findCase = (id: string, orgId: string) =>
  prisma.missingCase.findFirst({ where: { id, orgId } });

/** The bins worth searching for one case, best first. */
export async function GET(request: Request, context: Context) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const missing = await findCase((await context.params).id, session.orgId);
    if (!missing) return apiError("Missing case not found", 404);
    const { warehouseId } = missing;

    const [warehouse, locations, products, movements, mixUps] = await Promise.all([
      prisma.warehouse.findFirstOrThrow({
        where: { id: warehouseId, orgId: session.orgId },
        select: { layout: true },
      }),
      prisma.storageLocation.findMany({
        where: { warehouseId, isActive: true },
        include: {
          inventory: { where: { quantity: { gt: 0 } }, select: { productId: true } },
          boxes: { where: { removedAt: null, scannedAt: null }, select: { id: true } },
        },
      }),
      prisma.product.findMany({
        where: { orgId: session.orgId },
        select: { id: true, name: true, categoryId: true },
      }),
      prisma.inventoryTransaction.findMany({
        where: { warehouseId },
        orderBy: { createdAt: "desc" },
        take: 400,
        include: { performedBy: { select: { name: true } } },
      }),
      prisma.confusionEdge.findMany({ where: { orgId: session.orgId } }),
    ]);

    const layout = (warehouse.layout as WarehouseLayout | null) ?? layoutFromRacks(locations);
    const racks = new Map(layout?.elements.map((e) => [e.label, e]));

    const suggestions = rankBins({
      productId: missing.productId,
      expectedBinId: missing.expectedLocationId,
      checkedBinIds: missing.checkedLocationIds,
      bins: locations.map((l) => {
        const rack = racks.get(l.rack);
        return {
          id: l.id,
          code: l.code,
          rack: l.rack,
          shelf: l.shelf,
          bin: l.bin,
          x: rack ? rack.x + rack.w / 2 : 0,
          y: rack ? rack.y + rack.h / 2 : 0,
          held: l.inventory.map((i) => i.productId),
          waiting: l.boxes.length,
        };
      }),
      products: products.map((p) => ({ id: p.id, name: p.name, category: p.categoryId })),
      movements: movements.flatMap((m) => {
        const binId = m.toLocationId ?? m.fromLocationId;
        if (!binId) return [];
        return {
          at: m.createdAt,
          productId: m.productId,
          personId: m.performedById,
          person: m.performedBy?.name ?? "Someone",
          binId,
        };
      }),
      mixUps: mixUps.map((e) => ({ a: e.productAId, b: e.productBId, weight: e.weight })),
    });

    return apiSuccess({ suggestions, checked: missing.checkedLocationIds.length });
  } catch (error) {
    return handleApiError(error);
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("NOT_HERE"), locationId: z.string().min(1) }),
  z.object({ action: z.literal("START_OVER") }),
  z.object({ action: z.literal("DISMISS") }),
  z.object({
    action: z.literal("FOUND"),
    locationId: z.string().min(1),
    /** True when the stock was left where it turned up instead of being put back. */
    leftThere: z.boolean().default(false),
    /** The box in the worker's hand, when they scanned it. */
    boxCode: z.string().trim().max(60).optional(),
  }),
]);

export async function POST(request: Request, context: Context) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const missing = await findCase((await context.params).id, session.orgId);
    if (!missing) return apiError("Missing case not found", 404);
    if (missing.status === "RESOLVED" || missing.status === "DISMISSED") {
      return apiError("This case is already closed", 409);
    }
    const body = actionSchema.parse(await request.json());

    if (body.action === "START_OVER" || body.action === "DISMISS") {
      await prisma.missingCase.update({
        where: { id: missing.id },
        data:
          body.action === "DISMISS"
            ? { status: "DISMISSED", resolvedById: session.sub, resolvedAt: new Date() }
            : { checkedLocationIds: [] },
      });
      return apiSuccess({ ok: true });
    }

    // Only a bin of the same warehouse, which the case already ties to this workspace.
    const bin = await prisma.storageLocation.findFirst({
      where: { id: body.locationId, warehouseId: missing.warehouseId },
      select: { id: true, inventory: { select: { productId: true, quantity: true } } },
    });
    if (!bin) return apiError("Bin not found in this warehouse", 404);

    if (body.action === "NOT_HERE") {
      await prisma.missingCase.update({
        where: { id: missing.id },
        data: {
          status: "IN_PROGRESS",
          checkedLocationIds: [...new Set([...missing.checkedLocationIds, bin.id])],
        },
      });
      return apiSuccess({ ok: true });
    }

    await prisma.$transaction(
      async (tx) => {
        // Putting it back changes no stock: the records never said it had moved.
        if (body.leftThere && bin.id !== missing.expectedLocationId) {
          const from = {
            productId: missing.productId,
            locationId: missing.expectedLocationId,
          };
          const box = await tx.stockBox.findFirst({
            where: { ...from, removedAt: null, code: body.boxCode },
            orderBy: { createdAt: "asc" },
          });
          if (body.boxCode && !box) {
            throw new InventoryError("That box is not recorded in the old bin", 409);
          }
          const held = await tx.inventory.findUnique({
            where: { productId_locationId: from },
          });
          const quantity = box?.quantity ?? held?.quantity ?? 0;
          if (!quantity) throw new InventoryError("No stock is recorded in the old bin", 409);
          await applyStockOperation(tx, {
            operationId: `found-${randomUUID()}`,
            type: "TRANSFER",
            productId: missing.productId,
            fromLocationId: missing.expectedLocationId,
            toLocationId: bin.id,
            quantity,
            boxId: box?.id,
            reason: "Missing item found and left in this bin",
            performedById: session.sub,
            orgId: session.orgId,
          });
        }

        // Remember which products get mixed up, to rank that bin higher next time.
        const other = bin.inventory.find(
          (i) => i.productId !== missing.productId && i.quantity > 0
        );
        if (other && bin.id !== missing.expectedLocationId) {
          const [a, b] = [missing.productId, other.productId].sort() as [string, string];
          await tx.confusionEdge.upsert({
            where: {
              orgId_productAId_productBId: { orgId: session.orgId, productAId: a, productBId: b },
            },
            update: { weight: { increment: 0.5 } },
            create: { orgId: session.orgId, productAId: a, productBId: b, weight: 1.5 },
          });
        }

        await tx.missingCase.update({
          where: { id: missing.id },
          data: {
            status: "RESOLVED",
            foundLocationId: bin.id,
            resolvedById: session.sub,
            resolvedAt: new Date(),
          },
        });
      },
      { timeout: 20_000 }
    );
    return apiSuccess({ ok: true });
  } catch (error) {
    if (error instanceof InventoryError) return apiError(error.message, error.statusCode);
    return handleApiError(error);
  }
}
