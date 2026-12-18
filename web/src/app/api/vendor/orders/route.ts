import { prisma } from "@/lib/db";
import { documentLinks } from "@/lib/documents";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

/** The signed-in vendor's own orders. Nothing else of the buyer's is returned. */
export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "vendor:orders");
    const orders = await prisma.purchaseOrder.findMany({
      where: {
        supplier: { userId: session.sub },
        status: { in: ["APPROVED", "SENT", "RECEIVED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        poNumber: true,
        status: true,
        notes: true,
        createdAt: true,
        expectedAt: true,
        deadlineAt: true,
        vendorNote: true,
        items: {
          select: {
            id: true,
            quantity: true,
            dispatchedQty: true,
            boxSize: true,
            packType: true,
            packInner: true,
            product: { select: { sku: true, name: true, unitOfMeasure: true } },
          },
        },
      },
    });
    return apiSuccess({
      orders: await Promise.all(
        orders.map(async (o) => ({ ...o, documents: await documentLinks(o) }))
      ),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
