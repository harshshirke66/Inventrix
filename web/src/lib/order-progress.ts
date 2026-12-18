/** How far a vendor has got with sending an order. */
export function dispatchProgress(items: Array<{ quantity: number; dispatchedQty: number }>) {
  const ordered = items.reduce((sum, i) => sum + i.quantity, 0);
  const dispatched = items.reduce((sum, i) => sum + Math.min(i.dispatchedQty, i.quantity), 0);
  const label =
    dispatched === 0
      ? "Not dispatched"
      : dispatched < ordered
        ? "Partly dispatched"
        : "Fully dispatched";
  return { ordered, dispatched, label };
}

/** Vendors are only called by the system between 10am and 6pm in India. */
export function isCallingHour(now: Date = new Date()) {
  const hour = new Date(now.getTime() + 5.5 * 3_600_000).getUTCHours();
  return hour >= 10 && hour < 18;
}

/**
 * Days an order is past what the buyer asked for, counting the vendor's own promised date:
 * promising a date after the deadline is already a delay. 0 when on time or received.
 */
export function daysLate(
  order: { status: string; deadlineAt: Date | string | null; expectedAt: Date | string | null },
  today: Date = new Date()
): number {
  if (order.status === "RECEIVED" || !order.deadlineAt) return 0;
  // Dates are stored as midnight UTC; "today" is the date in India.
  const day = (value: Date | string) => Math.floor(new Date(value).getTime() / 86_400_000);
  const now = Math.floor((today.getTime() + 5.5 * 3_600_000) / 86_400_000);
  const arrival = order.expectedAt ? Math.max(day(order.expectedAt), now) : now;
  return Math.max(0, arrival - day(order.deadlineAt));
}

/** Today in India, where the vendors are; "in two days" is counted from here. */
export const indiaToday = (now: Date = new Date()) =>
  new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
