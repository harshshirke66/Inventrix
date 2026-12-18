import { timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { chaseLateOrder } from "@/lib/order-calls";

/** Whether the request carries CRON_SECRET, compared without leaking it through timing. */
function fromScheduler(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

/** Run by an outside scheduler: rings every vendor who has a late order due a follow-up. */
export async function GET(request: Request) {
  try {
    if (!fromScheduler(request)) return apiError("Not allowed", 401);
    const vendors = await prisma.supplier.findMany({
      where: {
        isActive: true,
        userId: { not: null },
        purchaseOrders: {
          some: { status: { in: ["APPROVED", "SENT"] }, deadlineAt: { not: null } },
        },
      },
      select: { userId: true },
    });
    let failed = 0;
    for (const vendor of vendors) {
      // One vendor's failure must not stop the rest.
      await chaseLateOrder({ userId: vendor.userId! }).catch((error) => {
        failed++;
        console.error("Scheduled follow-up failed:", error);
      });
    }
    return apiSuccess({ vendorsChecked: vendors.length, failed });
  } catch (error) {
    return handleApiError(error);
  }
}
