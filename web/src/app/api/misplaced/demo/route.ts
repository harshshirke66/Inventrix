import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { seedMisplacedDemo } from "@/lib/misplaced-service";

/** Adds the demo warehouse to the workspace. A POST, so that opening a page never does it. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "warehouses:write");
    return apiSuccess(await seedMisplacedDemo(session.orgId, session.sub));
  } catch (error) {
    return handleApiError(error);
  }
}
