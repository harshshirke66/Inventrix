import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const decisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  rejectionReason: z.string().trim().max(300).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "procurement:approve");
    const { id } = await context.params;
    const body = await request.json();
    const parsed = decisionSchema.parse(body);

    const existing = await prisma.purchaseOrder.findFirst({
      where: { id, supplier: { orgId: session.orgId } },
      include: { quotation: { include: { supplierCall: true } } },
    });
    if (!existing) {
      return apiError("Purchase order not found", 404);
    }
    if (existing.status !== "PENDING_APPROVAL" && existing.status !== "DRAFT") {
      return apiError(`Purchase order is already in ${existing.status} state`, 409);
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: parsed.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        approvedById: session.sub,
        approvedAt: new Date(),
        rejectionReason: parsed.decision === "REJECT" ? parsed.rejectionReason || "Rejected by manager" : null,
      },
    });

    const requestId = existing.quotation?.supplierCall?.replenishmentRequestId;
    if (requestId) {
      await prisma.replenishmentRequest.update({
        where: { id: requestId },
        data: { status: parsed.decision === "APPROVE" ? "ORDERED" : "QUOTED" },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: parsed.decision === "APPROVE" ? "PURCHASE_ORDER_APPROVED" : "PURCHASE_ORDER_REJECTED",
        entityType: "purchase_order",
        entityId: id,
        metadata: { poNumber: existing.poNumber },
      },
    });

    return apiSuccess({ purchaseOrder: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
