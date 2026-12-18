import { z } from "zod";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { executeStockOperation, InventoryError } from "@/lib/inventory-service";

const stockOperationSchema = z.object({
  operationId: z.string().trim().min(4).max(120).optional(),
  productId: z.string().min(1),
  type: z.enum(["INWARD", "OUTWARD", "ADJUSTMENT", "TRANSFER"]),
  quantity: z.number().int().min(0),
  locationId: z.string().optional(),
  fromLocationId: z.string().optional(),
  toLocationId: z.string().optional(),
  reason: z.string().trim().max(300).optional(),
  referenceType: z.string().trim().max(60).optional(),
  referenceId: z.string().trim().max(100).optional(),
  minStockLevel: z.number().int().min(0).optional(),
  reorderQuantity: z.number().int().min(1).optional(),
  unitOfMeasure: z.string().trim().min(1).max(12).optional(),
  packSize: z.number().int().min(1).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId")?.trim() ?? "";
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 50)));

    const transactions = await prisma.inventoryTransaction.findMany({
      where: { warehouse: { orgId: session.orgId }, ...(productId ? { productId } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        product: { select: { id: true, sku: true, name: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        fromLocation: { select: { id: true, code: true } },
        toLocation: { select: { id: true, code: true } },
        performedBy: { select: { id: true, name: true, email: true } },
      },
    });

    return apiSuccess({ transactions });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const body = await request.json();
    const parsed = stockOperationSchema.parse(body);
    // These are saved on the product, so changing them needs that permission too.
    if (
      parsed.minStockLevel !== undefined ||
      parsed.reorderQuantity !== undefined ||
      parsed.unitOfMeasure !== undefined
    ) {
      await requireAuth(request, "products:write");
    }

    const result = await executeStockOperation({
      operationId: parsed.operationId ?? randomUUID(),
      productId: parsed.productId,
      type: parsed.type,
      quantity: parsed.quantity,
      locationId: parsed.locationId,
      fromLocationId: parsed.fromLocationId,
      toLocationId: parsed.toLocationId,
      reason: parsed.reason,
      referenceType: parsed.referenceType,
      referenceId: parsed.referenceId,
      performedById: session.sub,
      orgId: session.orgId,
      minStockLevel: parsed.minStockLevel,
      reorderQuantity: parsed.reorderQuantity,
      unitOfMeasure: parsed.unitOfMeasure,
      packSize: parsed.packSize,
    });

    return apiSuccess(result, result.idempotentReplay ? 200 : 201);
  } catch (error) {
    if (error instanceof InventoryError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
