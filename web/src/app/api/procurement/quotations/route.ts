import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:read");
    const { searchParams } = new URL(request.url);
    const productId = searchParams.get("productId")?.trim() ?? "";

    const quotations = await prisma.supplierQuotation.findMany({
      where: { supplier: { orgId: session.orgId }, ...(productId ? { productId } : {}) },
      orderBy: [{ isRecommended: "desc" }, { createdAt: "desc" }],
      include: {
        supplier: {
          select: { id: true, name: true, phone: true, reliabilityScore: true },
        },
        product: { select: { id: true, sku: true, name: true } },
        supplierCall: { select: { id: true, isSimulated: true, provider: true, status: true } },
      },
    });

    return apiSuccess({ quotations });
  } catch (error) {
    return handleApiError(error);
  }
}
