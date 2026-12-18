"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import type { ProductOption, Vendor } from "@/app/(dashboard)/suppliers/page";
import { apiFetch } from "@/lib/api-client";
import { PACK_TYPES, packName } from "@/lib/packing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const emptyLine = { productId: "", pack: "", quantity: "", unitPrice: "", perBox: "", boxes: "" };

type Line = typeof emptyLine;

/** Units in one pack; a pallet holds several boxes. 1 for loose goods. */
const packSize = (l: Line) =>
  l.pack ? Number(l.perBox) * (l.pack === "PALLET" ? Number(l.boxes) : 1) : 1;

/** An order to one vendor, for one product or several. */
export function VendorOrderForm({
  vendor,
  products,
  onPlaced,
}: {
  vendor: Vendor;
  products: ProductOption[];
  onPlaced: (message: string) => void;
}) {
  const [lines, setLines] = useState([emptyLine]);
  const [notes, setNotes] = useState("");
  const [deadline, setDeadline] = useState("");
  const filled = lines.filter((l) => l.productId && Number(l.quantity) > 0 && packSize(l) > 0);

  const place = useMutation({
    mutationFn: () =>
      apiFetch<{ order: { poNumber: string }; emailed: boolean }>("/api/vendor-orders", {
        method: "POST",
        body: JSON.stringify({
          supplierId: vendor.id,
          notes,
          ...(deadline ? { deadline } : {}),
          // With a pack type, the quantity typed is a number of packs. Prices are per unit.
          items: filled.map((l) => ({
            productId: l.productId,
            quantity: Number(l.quantity) * packSize(l),
            unitPrice: Number(l.unitPrice || 0),
            ...(l.pack ? { packType: l.pack, boxSize: packSize(l) } : {}),
            ...(l.pack === "PALLET" ? { packInner: Number(l.boxes) } : {}),
          })),
        }),
      }),
    onSuccess: (r) =>
      onPlaced(
        `${r.order.poNumber} placed with ${vendor.name}.` +
          (r.emailed ? " They were emailed." : " No email was sent.") +
          (vendor.userId ? "" : " Send them an invite so they can update it.")
      ),
  });

  const change = (index: number, patch: Partial<typeof emptyLine>) =>
    setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  return (
    <div className="space-y-2 rounded-md bg-slate-50 p-3">
      {lines.map((line, index) => (
        <div key={index} className="flex flex-wrap gap-2">
          <select
            aria-label="Product"
            className="h-10 min-w-48 flex-1 rounded-md border bg-white px-2 text-sm"
            value={line.productId}
            onChange={(e) =>
              change(index, {
                productId: e.target.value,
                // Their saved price, if there is one.
                unitPrice:
                  vendor.supplierProducts.find((p) => p.product.id === e.target.value)?.unitPrice ??
                  "",
              })
            }
          >
            <option value="">Select product</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </select>
          <Input
            type="number"
            min={1}
            aria-label="Quantity"
            placeholder={
              line.pack
                ? `No. of ${packName(line.pack, 2)}`
                : `Quantity ${products.find((p) => p.id === line.productId)?.unitOfMeasure ?? ""}`
            }
            className="w-32"
            value={line.quantity}
            onChange={(e) => change(index, { quantity: e.target.value })}
          />
          <select
            aria-label="Packaging"
            className="h-10 rounded-md border bg-white px-2 text-sm"
            value={line.pack}
            onChange={(e) => change(index, { pack: e.target.value, perBox: "", boxes: "" })}
          >
            <option value="">Loose</option>
            {PACK_TYPES.map((type) => (
              <option key={type} value={type}>
                In {packName(type, 2)}
              </option>
            ))}
          </select>
          {line.pack === "PALLET" && (
            <Input
              type="number"
              min={1}
              aria-label="Boxes on one pallet"
              placeholder="Boxes per pallet"
              className="w-36"
              value={line.boxes}
              onChange={(e) => change(index, { boxes: e.target.value })}
            />
          )}
          {line.pack && (
            <Input
              type="number"
              min={1}
              aria-label="Quantity in one pack"
              placeholder={`Qty per ${line.pack === "PALLET" ? "box" : packName(line.pack, 1)}`}
              className="w-36"
              value={line.perBox}
              onChange={(e) => change(index, { perBox: e.target.value })}
            />
          )}
          <Input
            type="number"
            min={0}
            aria-label="Price per unit"
            placeholder="Price ₹ (optional)"
            className="w-36"
            value={line.unitPrice}
            onChange={(e) => change(index, { unitPrice: e.target.value })}
          />
          {lines.length > 1 && (
            <Button
              variant="outline"
              aria-label="Remove line"
              onClick={() => setLines((all) => all.filter((_, i) => i !== index))}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => setLines((all) => [...all, emptyLine])}>
        <Plus className="h-3.5 w-3.5" />
        Add another product
      </Button>
      <label className="block text-xs text-slate-600">
        Deliver by
        <Input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </label>
      <Input
        placeholder="Message to the vendor (optional)"
        value={notes}
        maxLength={500}
        onChange={(e) => setNotes(e.target.value)}
      />
      <Button disabled={!filled.length || place.isPending} onClick={() => place.mutate()}>
        {place.isPending ? "Placing..." : "Place order"}
      </Button>
    </div>
  );
}
