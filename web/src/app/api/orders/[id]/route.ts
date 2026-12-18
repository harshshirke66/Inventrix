import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { cancelOrderAndRelease, OrderError } from "@/lib/order-service";

const updateOrderSchema = z.object({
  action: z.enum(["complete", "cancel"]),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth(request, "orders:read");
    const { id } = await context.params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        warehouse: true,
        items: { include: { product: true } },
        pickingTasks: {
          orderBy: { sequenceOrder: "asc" },
          include: { product: true, location: true },
        },
      },
    });
    if (!order) {
      return apiError("Order not found", 404);
    }
    return apiSuccess({ order });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "orders:write");
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateOrderSchema.parse(body);

    if (parsed.action === "cancel") {
      const cancelled = await cancelOrderAndRelease(id, session.sub);
      return apiSuccess({ order: cancelled });
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: { pickingTasks: true },
    });
    if (!order) {
      return apiError("Order not found", 404);
    }
    const incomplete = order.pickingTasks.some((t) => t.status !== "COMPLETED");
    if (incomplete) {
      return apiError("All picking tasks must be completed before completing order", 409);
    }

    const completed = await prisma.order.update({
      where: { id },
      data: { status: "COMPLETED" },
    });
    return apiSuccess({ order: completed });
  } catch (error) {
    if (error instanceof OrderError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
