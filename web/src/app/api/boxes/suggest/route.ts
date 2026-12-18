import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { suggestBins } from "@/lib/slotting-service";

/** Where a waiting box should go: the best bin and why. */
export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const code = new URL(request.url).searchParams.get("code")?.trim().toUpperCase();
    if (!code) return apiError("Give a box code", 400);

    const box = await prisma.stockBox.findFirst({
      where: { code, product: { orgId: session.orgId }, removedAt: null },
      select: { id: true },
    });
    if (!box) return apiError("No box has this code", 404);

    const [best] = await suggestBins(prisma, box.id);
    return apiSuccess({ suggestion: best ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}
