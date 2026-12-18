import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { ringingCallFor } from "@/lib/order-calls";

/** Polled by the vendor's app. */
export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "vendor:orders");
    const call = await ringingCallFor(session.sub);
    return apiSuccess({ call: call && { id: call.id, poNumber: call.order.poNumber } });
  } catch (error) {
    return handleApiError(error);
  }
}
