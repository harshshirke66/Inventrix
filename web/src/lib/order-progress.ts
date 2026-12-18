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
