import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const session = await requireAuth(request, "products:read");
    const { code } = await context.params;
    const trimmed = decodeURIComponent(code).trim();
    if (!trimmed) {
      return apiError("Barcode value is required", 400);
    }

    const product = await prisma.product.findFirst({
      where: {
        orgId: session.orgId,
        isArchived: false,
        OR: [{ barcode: trimmed }, { sku: trimmed.toUpperCase() }],
      },
      include: {
        category: { select: { id: true, name: true } },
        inventory: {
          include: {
            location: {
              include: { warehouse: { select: { id: true, code: true, name: true } } },
            },
          },
        },
      },
    });

    if (!product) {
      return apiError(`No active product found for barcode "${trimmed}"`, 404);
    }

    const totalStock = product.inventory.reduce((sum, i) => sum + i.quantity, 0);
    const reservedStock = product.inventory.reduce((sum, i) => sum + i.reservedQuantity, 0);

    return apiSuccess({
      product: {
        ...product,
        totalStock,
        reservedStock,
        availableStock: totalStock - reservedStock,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
