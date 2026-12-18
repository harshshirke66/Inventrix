"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { STOCK_UNITS, toBaseQuantity, unitsFor } from "@/lib/units";
import type { BoxRow } from "@/components/box-labels";

export interface StockProduct {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  imageUrl: string | null;
  unitOfMeasure: string;
  minStockLevel: number;
  reorderQuantity: number;
  totalStock: number;
  reservedStock: number;
  availableStock: number;
  inventory: Array<{
    quantity: number;
    reservedQuantity: number;
    location: { id: string; code: string; warehouse: { id: string; code: string; name: string } };
  }>;
}

export type StockAction = "INWARD" | "OUTWARD" | "TRANSFER" | "ADJUSTMENT";

const TITLES: Record<StockAction, string> = {
  INWARD: "Add stock",
  OUTWARD: "Remove stock",
  TRANSFER: "Move stock",
  ADJUSTMENT: "Correct the count",
};

const PACKAGE_UNITS = ["box", "carton", "packet", "bag", "drum", "pallet", "roll"];
const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1 text-xs font-medium text-slate-700">
      {label}
      {children}
    </label>
  );
}

/**
 * Asks only for the warehouse. The bin is filled in quietly until smart allocation arrives with
 * the phone app: one already holding the product, else the emptiest general-storage bin.
 */
function WarehousePicker({
  product,
  warehouseId,
  binId,
  excludeWarehouse,
  onChange,
}: {
  product: StockProduct;
  warehouseId: string;
  binId: string;
  excludeWarehouse?: string;
  onChange: (warehouseId: string, binId: string) => void;
}) {
  const { data: warehouses } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () =>
      apiFetch<{ warehouses: Array<{ id: string; code: string; name: string }> }>("/api/warehouses"),
  });
  const options = (warehouses?.warehouses ?? []).filter((w) => w.id !== excludeWarehouse);
  const holding = product.inventory.find((i) => i.quantity > 0)?.location.warehouse.id;
  const active =
    [warehouseId, holding].find((id) => options.some((w) => w.id === id)) ?? options[0]?.id ?? "";

  const { data: bins } = useQuery({
    queryKey: ["warehouse-locations", active],
    enabled: Boolean(active),
    queryFn: () =>
      apiFetch<{
        locations: Array<{
          id: string;
          code: string;
          availableCapacity: number;
          zone: { handlingType: string } | null;
        }>;
      }>(`/api/warehouses/${active}/locations`),
  });

  const holds = new Set(product.inventory.filter((i) => i.quantity > 0).map((i) => i.location.id));
  const general = (zone: { handlingType: string } | null) =>
    Number(!zone || zone.handlingType === "STANDARD");
  const suggested =
    [...(bins?.locations ?? [])].sort(
      (a, b) =>
        Number(holds.has(b.id)) - Number(holds.has(a.id)) ||
        general(b.zone) - general(a.zone) ||
        b.availableCapacity - a.availableCapacity ||
        a.code.localeCompare(b.code)
    )[0]?.id ?? "";

  useEffect(() => {
    if (binId !== suggested) onChange(active, suggested);
  }, [binId, suggested, active, onChange]);

  return (
    <>
      <Field label={excludeWarehouse ? "Move to" : "Warehouse"}>
        <select
          className={SELECT}
          value={active}
          onChange={(e) => onChange(e.target.value, "")}
          required
        >
          {options.map((w) => (
            <option key={w.id} value={w.id}>
              {w.code} — {w.name}
            </option>
          ))}
        </select>
      </Field>
      {warehouses && !options.length && (
        <p className="text-xs text-red-600">
          {excludeWarehouse ? "There is no other warehouse to move to." : "Add a warehouse first."}
        </p>
      )}
      {bins && !bins.locations.length && (
        <p className="text-xs text-red-600">This warehouse has no storage set up yet.</p>
      )}
    </>
  );
}

export function StockDialog({
  product,
  action,
  onClose,
  onDone,
}: {
  product: StockProduct;
  action: StockAction;
  onClose: () => void;
  onDone: (message: string, boxes: BoxRow[], unit: string) => void;
}) {
  const held = product.inventory.filter((i) => i.quantity > 0);
  const [sourceId, setSourceId] = useState(held[0]?.location.id ?? "");
  const [target, setTarget] = useState({ warehouseId: "", binId: "" });
  const [quantity, setQuantity] = useState("");
  // With no stock yet, any unit can be chosen and becomes the product's own.
  const unitOpen = action === "INWARD" && product.totalStock === 0;
  const unitChoices = unitOpen
    ? [...new Set([product.unitOfMeasure, ...STOCK_UNITS])]
    : unitsFor(product.unitOfMeasure);
  const [unit, setUnit] = useState(
    () => unitChoices.find((u) => u.toLowerCase() === product.unitOfMeasure.toLowerCase())!
  );
  const base = unitOpen ? unit : product.unitOfMeasure;
  const amount = quantity ? toBaseQuantity(Number(quantity), unit, base) : null;
  // Counted goods are one to a box unless said otherwise; weighed goods have to be told.
  const counted = unitsFor(base).length === 1;
  const [packText, setPack] = useState<string | null>(null);
  // Stock counted in boxes, bags and the like is already packed: one barcode each.
  const packaged = PACKAGE_UNITS.includes(base.toLowerCase());
  const pack = packaged ? "1" : (packText ?? (counted ? "1" : ""));
  const packSize = action === "INWARD" && pack ? toBaseQuantity(Number(pack), unit, base) : null;
  const boxCount = amount && packSize ? Math.ceil(amount / packSize) : 0;
  const [reason, setReason] = useState("");
  const [minStock, setMinStock] = useState(String(product.minStockLevel));
  const [reorderQty, setReorderQty] = useState(String(product.reorderQuantity));
  // Stable so the bin picker's suggestion effect does not run on every render.
  const [pick] = useState(() => (warehouseId: string, binId: string) =>
    setTarget({ warehouseId, binId })
  );

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const source = held.find((i) => i.location.id === sourceId);
  const movable = source ? source.quantity - source.reservedQuantity : 0;
  const problem = !quantity
    ? null
    : amount === null
      ? `This must come to a whole number of ${base}. Try a smaller unit.`
      : (action === "OUTWARD" || action === "TRANSFER") && amount > movable
        ? `Only ${movable} ${base} can be taken from here.`
        : action === "INWARD" && pack && !packSize
          ? `One packet must hold a whole number of ${base}.`
          : boxCount > 500
            ? "At most 500 boxes can be added at once."
            : null;

  const save = useMutation({
    mutationFn: () =>
      apiFetch<{ boxes?: BoxRow[] }>("/api/inventory/transactions", {
        method: "POST",
        body: JSON.stringify({
          productId: product.id,
          type: action,
          quantity: amount,
          ...(packSize ? { packSize } : {}),
          ...(unitOpen && unit !== product.unitOfMeasure ? { unitOfMeasure: unit } : {}),
          reason: reason || undefined,
          ...(action === "TRANSFER"
            ? { fromLocationId: sourceId, toLocationId: target.binId }
            : { locationId: action === "INWARD" ? target.binId : sourceId }),
          // Sent only when edited: changing alerts needs catalogue permission.
          ...(action === "INWARD" && minStock && Number(minStock) !== product.minStockLevel
            ? { minStockLevel: Number(minStock) }
            : {}),
          ...(action === "INWARD" && reorderQty && Number(reorderQty) !== product.reorderQuantity
            ? { reorderQuantity: Number(reorderQty) }
            : {}),
        }),
      }),
    onSuccess: ({ boxes }) =>
      onDone(`${TITLES[action]} saved for ${product.name}.`, boxes ?? [], base),
    onError: () => {},
  });

  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[action]}
        className="max-h-full w-full max-w-md space-y-3 overflow-y-auto rounded-lg bg-white p-4 shadow-xl"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{TITLES[action]}</h2>
            <p className="text-xs text-slate-500">
              {product.name} • {product.sku} • {product.totalStock} {product.unitOfMeasure} in stock
            </p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {action !== "INWARD" && (
          <Field label={action === "TRANSFER" ? "Move from" : "Warehouse"}>
            <select className={SELECT} value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
              {held.map((i) => (
                <option key={i.location.id} value={i.location.id}>
                  {i.location.warehouse.code} — {i.location.warehouse.name} ({i.quantity})
                  {/* Tell entries apart only when one warehouse holds it in several places. */}
                  {held.filter((o) => o.location.warehouse.id === i.location.warehouse.id).length > 1
                    ? ` • ${i.location.code}`
                    : ""}
                </option>
              ))}
            </select>
          </Field>
        )}

        {(action === "INWARD" || action === "TRANSFER") && (
          <WarehousePicker
            product={product}
            warehouseId={target.warehouseId}
            binId={target.binId}
            excludeWarehouse={action === "TRANSFER" ? source?.location.warehouse.id : undefined}
            onChange={pick}
          />
        )}

        <Field label={action === "ADJUSTMENT" ? "Actual quantity there now" : "Quantity"}>
          <div className="flex gap-2">
            <Input
              type="number"
              className="min-w-0 flex-1"
              autoFocus
              required
              min={0}
              step="any"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
            <select
              className="h-10 w-28 shrink-0 rounded-md border border-input bg-card px-2 text-sm"
              aria-label="Quantity unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              {unitChoices.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </Field>
        {problem ? (
          <p className="text-xs text-red-600">{problem}</p>
        ) : (
          amount !== null &&
          unit !== base && (
            <p className="text-xs text-slate-500">
              = {amount} {base}
            </p>
          )
        )}

        {action === "INWARD" && packaged && boxCount > 0 && boxCount <= 500 && (
          <p className="text-xs text-slate-500">
            {boxCount} {boxCount === 1 ? "barcode" : "different barcodes"} will be made, one for each{" "}
            {base.toLowerCase()}.
          </p>
        )}

        {action === "INWARD" && !packaged && (
          <Field
            label={
              counted ? `How many ${base} in one box` : `How much is in one box / packet (${unit})`
            }
          >
            <Input
              type="number"
              required
              min={0}
              step="any"
              placeholder="e.g. 50"
              value={pack}
              onChange={(e) => setPack(e.target.value)}
            />
            {boxCount > 0 && boxCount <= 500 && (
              <span className="block font-normal text-slate-500">
                {boxCount} {boxCount === 1 ? "barcode" : "different barcodes"} will be made.
              </span>
            )}
          </Field>
        )}

        {action === "INWARD" && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Alert when stock is at or below">
              <Input type="number" min={0} value={minStock} onChange={(e) => setMinStock(e.target.value)} />
            </Field>
            <Field label="Reorder quantity">
              <Input type="number" min={1} value={reorderQty} onChange={(e) => setReorderQty(e.target.value)} />
            </Field>
          </div>
        )}

        <Field label="Note (optional)">
          <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        </Field>

        {save.error && <p className="text-xs text-red-600">{save.error.message}</p>}
        <Button
          type="submit"
          className="w-full"
          disabled={
            save.isPending ||
            Boolean(problem) ||
            (action !== "ADJUSTMENT" && amount === 0) ||
            ((action === "INWARD" || action === "TRANSFER") && !target.binId)}
        >
          {save.isPending ? "Saving..." : TITLES[action]}
        </Button>
      </form>
    </div>
  );
}
