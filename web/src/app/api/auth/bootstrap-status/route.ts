import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError } from "@/lib/api-response";

export async function GET() {
  try {
    const userCount = await prisma.user.count();
    return apiSuccess({ needsBootstrap: userCount === 0 });
  } catch (error) {
    return handleApiError(error);
  }
}
