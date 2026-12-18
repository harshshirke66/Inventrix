import { z } from "zod";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { confirmPickingTask, OrderError } from "@/lib/order-service";

const confirmSchema = z.object({
  pickedQty: z.number().int().min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  try {
    const session = await requireAuth(request, "picking:execute");
    const { taskId } = await context.params;
    const body = await request.json();
    const parsed = confirmSchema.parse(body);

    const result = await confirmPickingTask(taskId, parsed.pickedQty, session.sub, session.orgId);
    return apiSuccess(result);
  } catch (error) {
    if (error instanceof OrderError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
