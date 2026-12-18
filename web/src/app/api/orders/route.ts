import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { createOrderAndReserve, OrderError } from "@/lib/order-service";

const createOrderSchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email().optional().or(z.literal("")),
  warehouseId: z.string().min(1),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1),
      })
    )
    .min(1),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "orders:read");
    const orders = await prisma.order.findMany({
      where: { warehouse: { orgId: session.orgId } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        warehouse: { select: { id: true, code: true, name: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true } } },
        },
        pickingTasks: {
          orderBy: { sequenceOrder: "asc" },
          include: {
            product: { select: { sku: true, name: true } },
            location: { select: { id: true, code: true, rack: true, shelf: true, bin: true } },
          },
        },
      },
    });
    return apiSuccess({ orders });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "orders:write");
    const body = await request.json();
    const parsed = createOrderSchema.parse(body);

    const order = await createOrderAndReserve({
      customerName: parsed.customerName,
      customerEmail: parsed.customerEmail || undefined,
      warehouseId: parsed.warehouseId,
      notes: parsed.notes,
      items: parsed.items,
      createdById: session.sub,
      orgId: session.orgId,
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "ORDER_CREATED",
        entityType: "order",
        entityId: order.id,
        metadata: { orderNumber: order.orderNumber },
      },
    });

    return apiSuccess({ order }, 201);
  } catch (error) {
    if (error instanceof OrderError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
