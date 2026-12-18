import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { RING_MS } from "@/lib/order-calls";

/** Rings the vendor's app about one order. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "procurement:write");
    const { id } = await context.params;
    const order = await prisma.purchaseOrder.findFirst({
      where: { id, supplier: { orgId: session.orgId }, status: { in: ["APPROVED", "SENT"] } },
      include: { supplier: { select: { userId: true } } },
    });
    if (!order) return apiError("Order not found, or it is already received", 404);
    if (!order.supplier.userId) return apiError("Invite this vendor to the app first", 409);

    const ringing = await prisma.orderCall.findFirst({
      where: { orderId: id, status: "RINGING", createdAt: { gt: new Date(Date.now() - RING_MS) } },
    });
    const call = ringing ?? (await prisma.orderCall.create({ data: { orderId: id } }));
    return apiSuccess({ callId: call.id }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
