import { z } from "zod";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { callAiMisplaced } from "@/lib/misplaced-service";

const simSchema = z.object({
  numTrials: z.number().int().min(10).max(500).default(200),
  seed: z.number().int().default(42),
});

export async function POST(request: Request) {
  try {
    await requireAuth(request, "inventory:read");
    const body = simSchema.parse(await request.json().catch(() => ({})));
    const result = await callAiMisplaced<Record<string, unknown>>("/misplaced/simulate", {
      num_trials: body.numTrials,
      seed: body.seed,
    });
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
