import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { applyStockOperation, InventoryError } from "@/lib/inventory-service";
import { suggestBins } from "@/lib/slotting-service";

const scanSchema = z.object({
  code: z.string().trim().min(3).max(80).toUpperCase(),
  /** The suggested bin the worker is putting the box in; left out, it stays where booked. */
  locationId: z.string().optional(),
});

/** A worker scanning a box in. Scanning the same box again changes nothing and says so. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const { code, locationId } = scanSchema.parse(await request.json());

    const where = { code, product: { orgId: session.orgId } };
    const found = await prisma.stockBox.findFirst({
      where,
      select: { id: true, removedAt: true, productId: true, locationId: true, quantity: true },
    });
    if (!found) {
      return apiError("No box has this code", 404);
    }
    if (found.removedAt) {
      return apiError("This box has already left the warehouse", 409);
    }

    // One transaction, so a move that fails leaves the box still waiting to be checked in.
    const count = await prisma.$transaction(
      async (tx) => {
        // Conditional, so two phones scanning at once cannot both count it.
        const { count } = await tx.stockBox.updateMany({
          where: { id: found.id, scannedAt: null },
          data: { scannedAt: new Date() },
        });
        if (!count) return count;

        if (locationId && locationId !== found.locationId) {
          // The bin may have filled up, or not be allowed, since it was suggested.
          const ranked = await suggestBins(tx, found.id);
          if (!ranked.some((s) => s.locationId === locationId)) {
            throw new InventoryError("That bin is no longer free. Scan the box again.", 409);
          }
          await applyStockOperation(tx, {
            operationId: `checkin-${found.id}`,
            productId: found.productId,
            type: "TRANSFER",
            quantity: found.quantity,
            fromLocationId: found.locationId,
            toLocationId: locationId,
            boxId: found.id,
            reason: "Put away at check-in",
            performedById: session.sub,
            orgId: session.orgId,
          });
        }
        await tx.auditLog.create({
          data: {
            userId: session.sub,
            action: "BOX_SCANNED_IN",
            entityType: "stock_box",
            entityId: found.id,
          },
        });
        return count;
      },
      { timeout: 20_000 }
    );

    const box = await prisma.stockBox.findUniqueOrThrow({
      where: { id: found.id },
      include: {
        product: { select: { id: true, name: true, sku: true, unitOfMeasure: true } },
        location: {
          select: { code: true, warehouse: { select: { id: true, code: true, name: true } } },
        },
      },
    });
    return apiSuccess({ box, alreadyScanned: count === 0 });
  } catch (error) {
    if (error instanceof InventoryError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
