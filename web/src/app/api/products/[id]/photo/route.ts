import { prisma } from "@/lib/db";
import { apiError, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "products:read");
    const { id } = await context.params;
    const photo = await prisma.productPhoto.findFirst({
      where: { productId: id, product: { orgId: session.orgId } },
    });
    if (!photo) {
      return apiError("Photo not found", 404);
    }
    return new Response(new Uint8Array(photo.data), {
      headers: { "Content-Type": photo.mime, "Cache-Control": "private, max-age=86400" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
