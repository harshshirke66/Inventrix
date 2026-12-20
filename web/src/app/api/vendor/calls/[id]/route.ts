import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordProof } from "@/lib/proofs";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { callInstructions, liveModel } from "@/lib/order-calls";
import { mailDispatchDocuments } from "@/lib/documents";
import { takeAiTurn } from "@/lib/limits";
import { dispatchUpdates, summarizeCall } from "@/lib/call-summary";

const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("answer") }),
  z.object({ action: z.literal("decline") }),
  z.object({
    action: z.literal("end"),
    transcript: z
      .array(z.object({ who: z.enum(["agent", "vendor"]), text: z.string().max(4000) }))
      .max(300),
  }),
]);

/** A one-use pass to Google's live voice service, so the real key never leaves the server. */
async function createLiveToken() {
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/auth_tokens", {
    method: "POST",
    headers: {
      "x-goog-api-key": process.env.GEMINI_API_KEY!,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      uses: 1,
      newSessionExpireTime: new Date(Date.now() + 2 * 60_000).toISOString(),
      expireTime: new Date(Date.now() + 15 * 60_000).toISOString(),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error("Live token failed:", res.status, (await res.text()).slice(0, 300));
    return null;
  }
  return ((await res.json()) as { name: string }).name;
}

/** The vendor answers, declines or finishes a follow-up call. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "vendor:orders");
    const { id } = await context.params;
    const body = bodySchema.parse(await request.json());
    const call = await prisma.orderCall.findFirst({
      where: { id, order: { supplier: { userId: session.sub } } },
      include: {
        order: {
          include: {
            supplier: true,
            items: { include: { product: { select: { name: true, unitOfMeasure: true } } } },
          },
        },
      },
    });
    if (!call) return apiError("Call not found", 404);

    if (body.action === "decline") {
      // Also how a phone gives up on a call it answered but could not connect.
      await prisma.orderCall.updateMany({
        where: { id, status: { in: ["RINGING", "IN_PROGRESS"] } },
        data: { status: "MISSED", endedAt: new Date() },
      });
      return apiSuccess({ status: "MISSED" });
    }

    if (body.action === "answer") {
      if (call.status !== "RINGING") return apiError("This call has ended", 409);
      if (!process.env.GEMINI_API_KEY) {
        return apiError("Voice calls are not set up: GEMINI_API_KEY is missing on the server", 503);
      }
      // Counted against the buyer's workspace, whose order the call is about.
      const orgId = call.order.supplier.orgId;
      if (!(await takeAiTurn("AI_CALL", { userId: session.sub, orgId }))) {
        return apiError("Today's voice call limit is used up. Update the order by hand.", 429);
      }
      const token = await createLiveToken();
      if (!token) return apiError("Could not start the voice service. Try again.", 502);
      // The vendor may have hung up while the pass was being made.
      const answered = await prisma.orderCall.updateMany({
        where: { id, status: "RINGING" },
        data: { status: "IN_PROGRESS" },
      });
      if (!answered.count) return apiError("This call has ended", 409);
      return apiSuccess({
        token,
        setup: {
          model: `models/${liveModel()}`,
          generationConfig: { responseModalities: ["AUDIO"] },
          systemInstruction: { parts: [{ text: callInstructions(call.order) }] },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
        },
      });
    }

    if (call.status !== "IN_PROGRESS") return apiError("This call has ended", 409);
    const spoke = body.transcript.some((t) => t.who === "vendor");
    // Claim the call first, so that repeating this request cannot run the summary again.
    const claimed = await prisma.orderCall.updateMany({
      where: { id, status: "IN_PROGRESS" },
      data: { status: spoke ? "DONE" : "MISSED" },
    });
    if (!claimed.count) return apiError("This call has ended", 409);
    const lines = call.order.items.map((i) => ({
      ...i,
      product: i.product.name,
      unit: i.product.unitOfMeasure,
    }));
    const result = spoke ? await summarizeCall(body.transcript, lines) : null;
    // The order may have been received while the call was going on.
    const open = call.order.status === "SENT" || call.order.status === "APPROVED";
    const dispatched = result && open ? dispatchUpdates(lines, result.dispatched) : [];
    await prisma.orderCall.update({
      where: { id },
      data: {
        transcript: body.transcript,
        summary: result?.summary ?? null,
        endedAt: new Date(),
      },
    });
    if (spoke) {
      await prisma.$transaction([
        ...dispatched.map((d) =>
          prisma.purchaseOrderItem.update({
            where: { id: d.id },
            data: { dispatchedQty: d.dispatched },
          })
        ),
        prisma.purchaseOrder.update({
          where: { id: call.orderId },
          data: {
            vendorUpdatedAt: new Date(),
            ...(result?.expectedDate ? { expectedAt: new Date(result.expectedDate) } : {}),
            ...(result?.delayReason || result?.pending
              ? { vendorNote: [result.pending, result.delayReason].filter(Boolean).join(" ") }
              : {}),
          },
        }),
        prisma.notification.create({
          data: {
            orgId: call.order.supplier.orgId,
            roleTarget: "ADMIN",
            type: "VENDOR_CALL",
            title: `Follow-up call for ${call.order.poNumber}`,
            message: result?.summary ?? "The call transcript is on the Vendors page.",
          },
        }),
      ]);
    }
    if (spoke) await recordProof(call.orderId, "call", call.id);
    if (dispatched.length) await recordProof(call.orderId, "dispatch");
    if (dispatched.length) await mailDispatchDocuments(call.orderId, request.url);
    return apiSuccess({ summary: result?.summary ?? null });
  } catch (error) {
    return handleApiError(error);
  }
}
