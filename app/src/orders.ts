/** A date this many days from today, as YYYY-MM-DD in the phone's own time zone. */
export function daysFromNow(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export const shortDate = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** Days past the buyer's deadline; a promised date after it already counts. Same rule as the server. */
export function daysLate(order: {
  status: string;
  deadlineAt: string | null;
  expectedAt: string | null;
}) {
  if (order.status === "RECEIVED" || !order.deadlineAt) return 0;
  const day = (value: string) => Math.floor(Date.parse(value.slice(0, 10)) / 86_400_000);
  const now = day(daysFromNow(0));
  const arrival = order.expectedAt ? Math.max(day(order.expectedAt), now) : now;
  return Math.max(0, arrival - day(order.deadlineAt));
}

/** "120 UNIT (10 boxes of 12)" */
export function amount(quantity: number, unit: string, boxSize: number | null) {
  const boxes = boxSize ? ` (${Math.floor(quantity / boxSize)} boxes of ${boxSize})` : "";
  return `${quantity} ${unit}${boxes}`;
}
