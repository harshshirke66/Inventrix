import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordProof } from "@/lib/proofs";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { applyStockOperation, InventoryError } from "@/lib/inventory-service";

const receiveSchema = z.object({ locationId: z.string().min(1) });

/** Puts an approved purchase order's goods into a bin and closes the order. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const { id } = await context.params;
    const { locationId } = receiveSchema.parse(await request.json());

    const po = await prisma.purchaseOrder.findFirst({
      where: { id, supplier: { orgId: session.orgId } },
      include: { items: true, quotation: { include: { supplierCall: true } } },
    });
    if (!po) {
      return apiError("Purchase order not found", 404);
    }

    await prisma.$transaction(async (tx) => {
      // Claiming the status first stops the same delivery being received twice.
      const claimed = await tx.purchaseOrder.updateMany({
        where: { id, status: { in: ["APPROVED", "SENT"] } },
        data: { status: "RECEIVED" },
      });
      if (!claimed.count) {
        throw new InventoryError("Only an approved purchase order can be received", 409);
      }
      for (const item of po.items) {
        await applyStockOperation(tx, {
          operationId: `po-${item.id}`,
          productId: item.productId,
          type: "INWARD",
          quantity: item.quantity,
          locationId,
          reason: `Received ${po.poNumber}`,
          referenceType: "purchase_order",
          referenceId: po.id,
          performedById: session.sub,
          orgId: session.orgId,
        });
      }
      const requestId = po.quotation?.supplierCall?.replenishmentRequestId;
      if (requestId) {
        await tx.replenishmentRequest.update({
          where: { id: requestId },
          data: { status: "CLOSED" },
        });
      }
      await tx.auditLog.create({
        data: {
          userId: session.sub,
          action: "PURCHASE_ORDER_RECEIVED",
          entityType: "purchase_order",
          entityId: po.id,
          metadata: { poNumber: po.poNumber, locationId },
        },
      });
    });

    await recordProof(id, "receipt");
    return apiSuccess({ received: true });
  } catch (error) {
    if (error instanceof InventoryError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
