import { prisma } from "@/lib/db";
import { daysLate } from "@/lib/order-progress";

/** How long a call rings before it counts as missed. */
export const RING_MS = 60_000;
/** A late order is chased again only after this long. */
const CHASE_EVERY_MS = 12 * 3_600_000;

/** Model for live voice; overridable because Google renames these often. */
export const liveModel = () => process.env.GEMINI_LIVE_MODEL || "gemini-live-1";

/** The call this vendor's phone should be ringing for, placing one first if an order is late. */
export async function ringingCallFor(vendorUserId: string) {
  const mine = { order: { supplier: { userId: vendorUserId } } };
  await prisma.orderCall.updateMany({
    where: { ...mine, status: "RINGING", createdAt: { lt: new Date(Date.now() - RING_MS) } },
    data: { status: "MISSED", endedAt: new Date() },
  });

  const find = () =>
    prisma.orderCall.findFirst({
      where: { ...mine, status: "RINGING" },
      orderBy: { createdAt: "desc" },
      select: { id: true, order: { select: { poNumber: true } } },
    });
  const ringing = await find();
  if (ringing) return ringing;

  const orders = await prisma.purchaseOrder.findMany({
    where: {
      supplier: { userId: vendorUserId },
      status: { in: ["APPROVED", "SENT"] },
      deadlineAt: { not: null },
      followups: { none: { createdAt: { gt: new Date(Date.now() - CHASE_EVERY_MS) } } },
    },
    orderBy: { deadlineAt: "asc" },
    select: { id: true, status: true, deadlineAt: true, expectedAt: true },
  });
  const late = orders.find((o) => daysLate(o) > 0);
  if (!late) return null;
  await prisma.orderCall.create({ data: { orderId: late.id, automatic: true } });
  return find();
}

/** What the voice agent is told before it speaks. Only this order's details are included. */
export function callInstructions(order: {
  poNumber: string;
  deadlineAt: Date | null;
  expectedAt: Date | null;
  status: string;
  supplier: { name: string; contactName: string | null };
  items: Array<{
    quantity: number;
    dispatchedQty: number;
    boxSize: number | null;
    product: { name: string; unitOfMeasure: string };
  }>;
}) {
  const date = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "not given");
  const late = daysLate(order);
  return [
    "You are the follow-up assistant of the buyer, calling a vendor about one purchase order.",
    "Speak politely and professionally, in short sentences. Start in Hinglish and follow the language the vendor uses.",
    "Say at the start that you are an AI assistant calling from INVENTRIX and that the call is recorded.",
    `Vendor: ${order.supplier.name}${order.supplier.contactName ? `, contact ${order.supplier.contactName}` : ""}.`,
    `Order ${order.poNumber}. Needed by ${date(order.deadlineAt)}. Vendor's promised arrival: ${date(order.expectedAt)}.`,
    ...order.items.map((i) => {
      const boxes = i.boxSize ? ` (${i.quantity / i.boxSize} boxes of ${i.boxSize})` : "";
      return `- ${i.product.name}: ordered ${i.quantity} ${i.product.unitOfMeasure}${boxes}, dispatched ${i.dispatchedQty}.`;
    }),
    late
      ? `The order is ${late} day(s) late. Ask the reason for the delay and a firm new arrival date.`
      : "Ask how much has been dispatched and when it will arrive.",
    "Ask one question at a time. Repeat back the date and quantities to confirm them.",
    "Do not promise payments, prices or changes to the order. Then thank them and say goodbye.",
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
  ].join("\n");
}
