import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { MAX_BOXES } from "@/lib/box-service";

/** Looks up one box by its code, or lists the boxes of a product. */
export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code")?.trim().toUpperCase();
    const productId = searchParams.get("productId")?.trim();
    if (!code && !productId) {
      return apiError("Give a box code or a product", 400);
    }

    const boxes = await prisma.stockBox.findMany({
      where: {
        product: { orgId: session.orgId },
        ...(code ? { code } : { productId, removedAt: null }),
      },
      orderBy: { seq: "desc" },
      take: MAX_BOXES,
      include: {
        product: { select: { name: true, sku: true, unitOfMeasure: true } },
        location: {
          select: { code: true, warehouse: { select: { id: true, code: true, name: true } } },
        },
      },
    });

    return apiSuccess({ boxes });
  } catch (error) {
    return handleApiError(error);
  }
}
