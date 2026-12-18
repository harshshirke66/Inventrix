import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { MAX_BOXES } from "@/lib/box-service";

/** One box by its code, the boxes of a product, or those waiting for or past check-in. */
export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const { searchParams } = new URL(request.url);
    const code = searchParams.get("code")?.trim().toUpperCase();
    const productId = searchParams.get("productId")?.trim();
    const pending = searchParams.get("pending") === "1";
    const checked = searchParams.get("checked") === "1";
    if (!code && !productId && !pending && !checked) {
      return apiError("Give a box code or a product", 400);
    }

    const boxes = await prisma.stockBox.findMany({
      where: {
        product: { orgId: session.orgId },
        ...(code
          ? { code }
          : productId
            ? { productId, removedAt: null }
            : { scannedAt: checked ? { not: null } : null, removedAt: null }),
      },
      // Waiting boxes are worked oldest first; check-ins are read newest first.
      orderBy:
        code || productId
          ? { seq: "desc" }
          : checked
            ? { scannedAt: "desc" }
            : [{ createdAt: "asc" }, { seq: "asc" }],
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
