import { prisma } from "@/lib/db";
import { daysLate, indiaToday, isCallingHour } from "@/lib/order-progress";
import { describeAmount, describeQuantity } from "@/lib/packing";
import { sendCallPush } from "@/lib/push";

/** How long a call waits to be answered: long enough to open the app from a notification. */
export const RING_MS = 5 * 60_000;
/** Longer than any real call lasts: ringing time plus the voice pass's 15 minutes. */
const CALL_MS = RING_MS + 15 * 60_000;
/** A late order is chased again only after this long. */
const CHASE_EVERY_MS = 12 * 3_600_000;

/** Model for live voice; overridable because Google renames these often. */
export const liveModel = () => process.env.GEMINI_LIVE_MODEL || "gemini-live-1";

/** Closes calls nobody answered, or that a phone dropped without saying so. */
export async function expireStaleCalls(order: { supplier: { userId: string } | { orgId: string } }) {
  const before = (ms: number) => new Date(Date.now() - ms);
  await prisma.orderCall.updateMany({
    where: {
      order,
      OR: [
        { status: "RINGING", createdAt: { lt: before(RING_MS) } },
        { status: "IN_PROGRESS", createdAt: { lt: before(CALL_MS) } },
      ],
    },
    data: { status: "MISSED", endedAt: new Date() },
  });
}

/** Starts an order ringing, or returns the call already ringing for it. */
export async function ringOrder(orderId: string, automatic = false) {
  const ringing = await prisma.orderCall.findFirst({
    where: { orderId, status: "RINGING", createdAt: { gt: new Date(Date.now() - RING_MS) } },
  });
  if (ringing) return ringing;
  const call = await prisma.orderCall.create({
    data: { orderId, automatic },
    include: { order: { select: { poNumber: true, supplier: { select: { userId: true } } } } },
  });
  const userId = call.order.supplier.userId;
  if (userId) await sendCallPush(userId, call.order.poNumber);
  return call;
}

/** Rings the first late order, among those matching, that has not been chased lately. */
export async function chaseLateOrder(supplier: { userId: string } | { orgId: string }) {
  if (!isCallingHour()) return;
  const orders = await prisma.purchaseOrder.findMany({
    where: {
      supplier: "userId" in supplier ? supplier : { ...supplier, userId: { not: null } },
      status: { in: ["APPROVED", "SENT"] },
      deadlineAt: { not: null },
      followups: { none: { createdAt: { gt: new Date(Date.now() - CHASE_EVERY_MS) } } },
    },
    orderBy: { deadlineAt: "asc" },
    select: { id: true, status: true, deadlineAt: true, expectedAt: true },
  });
  const late = orders.find((o) => daysLate(o) > 0);
  if (late) await ringOrder(late.id, true);
}

/** The call this vendor's phone should be ringing for, placing one first if an order is late. */
export async function ringingCallFor(vendorUserId: string) {
  const mine = { order: { supplier: { userId: vendorUserId } } };
  await expireStaleCalls({ supplier: { userId: vendorUserId } });

  const find = () =>
    prisma.orderCall.findFirst({
      where: { ...mine, status: "RINGING" },
      orderBy: { createdAt: "desc" },
      select: { id: true, order: { select: { poNumber: true } } },
    });
  const ringing = await find();
  if (ringing) return ringing;

  await chaseLateOrder({ userId: vendorUserId });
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
    packType: string | null;
    packInner: number | null;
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
      const line = { ...i, unit: i.product.unitOfMeasure };
      const left = i.quantity - i.dispatchedQty;
      return `- ${i.product.name}: ordered ${describeQuantity(line)}, dispatched ${describeAmount(i.dispatchedQty, line)}, still pending ${left ? describeAmount(left, line) : "nothing"}.`;
    }),
    late
      ? `The order is ${late} day(s) late. Ask the reason for the delay and a firm new arrival date.`
      : "Ask how much has been dispatched and when it will arrive.",
    "Ask one question at a time. Repeat back the date and quantities to confirm them.",
    "Every ordered pack must be accounted for. If the vendor mentions only part of an order (say 2 of 5 boxes), state how many are still pending and ask when those will be dispatched and arrive.",
    "Do not say goodbye until the vendor has answered about the pending quantity, or has clearly said they cannot confirm it.",
    "Before ending, repeat for each product: dispatched, pending, and the date for each.",
    "Do not promise payments, prices or changes to the order. Then thank them and say goodbye.",
    `Today is ${indiaToday()}.`,
  ].join("\n");
}
