import { z } from "zod";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { takeAiTurn } from "@/lib/limits";
import { normalizeLayout } from "@/lib/warehouse-layout";

export const maxDuration = 90;

const requestSchema = z.object({
  images: z
    .array(
      z.object({
        mime_type: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
        data: z.string().min(1),
      })
    )
    .min(1)
    .max(3),
  notes: z.string().trim().max(500).default(""),
  /** Width divided by height of the first image; used to size the floor of a drawing. */
  imageAspect: z.number().positive().max(20).optional(),
});

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "warehouses:write");
    const { imageAspect, ...parsed } = requestSchema.parse(await request.json());

    const aiUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
    if (!(await takeAiTurn("AI_MAP", { userId: session.sub, orgId: session.orgId }))) {
      return apiError("Today's AI mapping limit is used up. You can draw the map yourself.", 429);
    }
    let res: Response;
    try {
      res = await fetch(`${aiUrl}/vision/warehouse-layout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-ai-key": process.env.AI_SERVICE_API_KEY || "",
        },
        body: JSON.stringify(parsed),
        signal: AbortSignal.timeout(85_000),
      });
    } catch {
      return apiError("AI service is unreachable. Try again, or draw the map yourself.", 503);
    }

    if (res.status === 503) {
      return apiError("AI mapping is not configured yet. You can draw the map yourself.", 503);
    }
    if (res.status === 422) {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") return apiError(body.detail, 422);
    }
    if (!res.ok) {
      return apiError("AI could not read this image. Try a clearer photo or a blueprint.", 502);
    }

    const json = (await res.json()) as { layout?: { notes?: unknown } };
    const layout = normalizeLayout(json.layout, imageAspect);
    if (!layout.elements.length) {
      return apiError("No racks or areas were detected. Try a clearer photo or a blueprint.", 422);
    }

    const notes = typeof json.layout?.notes === "string" ? json.layout.notes.slice(0, 400) : "";
    return apiSuccess({ layout, notes });
  } catch (error) {
    return handleApiError(error);
  }
}
