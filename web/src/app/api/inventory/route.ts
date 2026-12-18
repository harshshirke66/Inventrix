import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const { searchParams } = new URL(request.url);
    const warehouseId = searchParams.get("warehouseId")?.trim() ?? "";

    const inventory = await prisma.inventory.findMany({
      where: {
        ...(warehouseId ? { location: { warehouseId } } : {}),
        product: { orgId: session.orgId, isArchived: false },
      },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            barcode: true,
            name: true,
            unitOfMeasure: true,
            minStockLevel: true,
            reorderQuantity: true,
            category: { select: { name: true } },
          },
        },
        location: {
          select: {
            id: true,
            code: true,
            capacity: true,
            warehouse: { select: { id: true, code: true, name: true } },
            zone: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: [{ product: { name: "asc" } }],
    });

    return apiSuccess({ inventory });
  } catch (error) {
    return handleApiError(error);
  }
}
