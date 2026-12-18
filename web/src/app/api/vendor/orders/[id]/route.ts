import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordProof } from "@/lib/proofs";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { dispatchProgress } from "@/lib/order-progress";
import { mailDispatchDocuments } from "@/lib/documents";

const updateSchema = z.object({
  items: z
    .array(z.object({ id: z.string().min(1), dispatched: z.number().int().min(0) }))
    .min(1)
    .max(50),
  /** YYYY-MM-DD, or empty when the vendor cannot say yet. */
  expectedDate: z.union([z.string().date(), z.literal("")]).optional(),
  note: z.string().trim().max(500).optional(),
});

/** The vendor says how much has been dispatched and when it should arrive. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "vendor:orders");
    const { id } = await context.params;
    const body = updateSchema.parse(await request.json());

    const order = await prisma.purchaseOrder.findFirst({
      where: { id, supplier: { userId: session.sub } },
      include: { items: true, supplier: { select: { name: true, orgId: true } } },
    });
    if (!order) return apiError("Order not found", 404);
    if (order.status !== "SENT" && order.status !== "APPROVED") {
      return apiError("This order can no longer be changed", 409);
    }
    const before = dispatchProgress(order.items).dispatched;
    const lines = new Map(order.items.map((i) => [i.id, i]));
    for (const { id: itemId, dispatched } of body.items) {
      const line = lines.get(itemId);
      if (!line) return apiError("That line is not part of this order", 404);
      if (dispatched > line.quantity) {
        return apiError(`Only ${line.quantity} were ordered on that line`, 400);
      }
      line.dispatchedQty = dispatched;
    }

    const progress = dispatchProgress(order.items);
    await prisma.$transaction([
      ...body.items.map((i) =>
        prisma.purchaseOrderItem.update({
          where: { id: i.id },
          data: { dispatchedQty: i.dispatched },
        })
      ),
      prisma.purchaseOrder.update({
        where: { id },
        data: {
          vendorUpdatedAt: new Date(),
          ...(body.expectedDate !== undefined
            ? { expectedAt: body.expectedDate ? new Date(body.expectedDate) : null }
            : {}),
          ...(body.note !== undefined ? { vendorNote: body.note || null } : {}),
        },
      }),
      prisma.notification.create({
        data: {
          orgId: order.supplier.orgId,
          roleTarget: "ADMIN",
          type: "VENDOR_UPDATE",
          title: `${order.supplier.name} updated ${order.poNumber}`,
          message: `${progress.label}: ${progress.dispatched} of ${progress.ordered}.`,
        },
      }),
    ]);
    if (progress.dispatched !== before) await recordProof(id, "dispatch");
    if (progress.dispatched > before) await mailDispatchDocuments(id, request.url);
    return apiSuccess({ progress });
  } catch (error) {
    return handleApiError(error);
  }
}
