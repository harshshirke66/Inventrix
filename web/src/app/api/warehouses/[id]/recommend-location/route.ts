import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { scoreStorageLocations } from "@/lib/order-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "warehouses:read");
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId") ?? "";
    const quantity = Math.max(1, Number(searchParams.get("quantity") ?? 1));

    if (!productId) {
      return apiError("productId query parameter is required", 400);
    }

    const locations = await prisma.storageLocation.findMany({
      where: { warehouseId: id, isActive: true, warehouse: { orgId: session.orgId } },
      include: {
        inventory: { select: { productId: true, quantity: true } },
      },
    });

    const candidates = scoreStorageLocations(
      locations.map((l) => ({
        id: l.id,
        code: l.code,
        capacity: l.capacity,
        occupied: l.inventory.reduce((sum, i) => sum + i.quantity, 0),
        pickingFrequency: l.pickingFrequency,
        hasSameProduct: l.inventory.some((i) => i.productId === productId && i.quantity > 0),
      })),
      quantity
    );

    return apiSuccess({ recommendations: candidates.slice(0, 5) });
  } catch (error) {
    return handleApiError(error);
  }
}
