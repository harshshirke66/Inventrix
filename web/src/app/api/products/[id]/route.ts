import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  barcode: z.string().trim().min(3).max(80).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  categoryId: z.string().nullable().optional(),
  unitOfMeasure: z.string().trim().min(1).max(30).optional(),
  storageType: z.enum(["STANDARD", "COLD", "HAZMAT", "HIGH_VALUE"]).optional(),
  imageUrl: z.string().trim().url().nullable().optional(),
  minStockLevel: z.number().int().min(0).optional(),
  reorderQuantity: z.number().int().min(1).optional(),
  isArchived: z.boolean().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "products:read");
    const { id } = await context.params;
    const product = await prisma.product.findFirst({
      where: { id, orgId: session.orgId },
      include: {
        category: true,
        inventory: {
          include: {
            location: {
              include: { warehouse: true, zone: true },
            },
          },
        },
        supplierProducts: {
          include: { supplier: true },
        },
      },
    });
    if (!product) {
      return apiError("Product not found", 404);
    }
    return apiSuccess({ product });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "products:write");
    const { id } = await context.params;
    const body = await request.json();
    const parsed = updateProductSchema.parse(body);

    const existing = await prisma.product.findFirst({ where: { id, orgId: session.orgId } });
    if (!existing) {
      return apiError("Product not found", 404);
    }

    if (parsed.barcode) {
      const conflict = await prisma.product.findFirst({
        where: { orgId: session.orgId, barcode: parsed.barcode, id: { not: id } },
      });
      if (conflict) {
        return apiError("Barcode is already assigned to another product", 409);
      }
    }

    if (parsed.categoryId) {
      const category = await prisma.category.findFirst({
        where: { id: parsed.categoryId, orgId: session.orgId },
      });
      if (!category) {
        return apiError("Category not found", 404);
      }
    }

    const updated = await prisma.product.update({
      where: { id },
      data: parsed,
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "PRODUCT_UPDATED",
        entityType: "product",
        entityId: id,
      },
    });

    return apiSuccess({ product: updated });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "products:write");
    const { id } = await context.params;

    const existing = await prisma.product.findFirst({ where: { id, orgId: session.orgId } });
    if (!existing) {
      return apiError("Product not found", 404);
    }

    const archived = await prisma.product.update({
      where: { id },
      data: { isArchived: true },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "PRODUCT_ARCHIVED",
        entityType: "product",
        entityId: id,
      },
    });

    return apiSuccess({ product: archived });
  } catch (error) {
    return handleApiError(error);
  }
}
