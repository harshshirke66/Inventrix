import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "picking:execute");
    const tasks = await prisma.pickingTask.findMany({
      where: {
        status: { not: "COMPLETED" },
        order: {
          status: { notIn: ["CANCELLED", "COMPLETED"] },
          warehouse: { orgId: session.orgId },
        },
      },
      orderBy: [{ orderId: "asc" }, { sequenceOrder: "asc" }],
      include: {
        order: { select: { id: true, orderNumber: true, customerName: true } },
        product: { select: { id: true, sku: true, barcode: true, name: true } },
        location: {
          select: {
            id: true,
            code: true,
            warehouse: { select: { id: true, code: true, name: true } },
          },
        },
      },
    });
    return apiSuccess({ tasks });
  } catch (error) {
    return handleApiError(error);
  }
}
