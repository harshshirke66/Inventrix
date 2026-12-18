"use client";

import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface LabelProduct {
  name: string;
  sku: string;
  barcode: string | null;
  weight?: number | null;
  weightUnit?: string;
}

/** Sends the labels to the printer from a hidden frame, one label per 50 × 30 mm page. */
export function printLabels(labels: string[]) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(`<!doctype html><title>Labels</title><style>
    @page { size: 50mm 30mm; margin: 0 }
    body { margin: 0; font-family: system-ui, sans-serif; text-align: center }
    .label { width: 50mm; height: 30mm; overflow: hidden; page-break-after: always;
      display: flex; flex-direction: column; justify-content: center; align-items: center }
    .name { font-size: 8pt; font-weight: 700; max-width: 46mm; white-space: nowrap; overflow: hidden }
    .meta { font-size: 6pt }
    svg { max-width: 46mm; height: 17mm }
  </style>${labels.map((label) => `<div class="label">${label}</div>`).join("")}`);
  doc.close();
  const view = frame.contentWindow!;
  view.onafterprint = () => frame.remove();
  view.focus();
  view.print();
}

export function BarcodeLabel({ product, onClose }: { product: LabelProduct; onClose: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const [copies, setCopies] = useState("1");
  const [error, setError] = useState(false);
  const code = product.barcode || product.sku;

  useEffect(() => {
    try {
      JsBarcode(svg.current, code, {
        format: "CODE128",
        height: 50,
        width: 2,
        fontSize: 16,
        margin: 4,
      });
      // A viewBox lets the drawing shrink to the label instead of being cut off.
      const el = svg.current!;
      const [width, height] = ["width", "height"].map((a) => parseFloat(el.getAttribute(a)!));
      el.setAttribute("viewBox", `0 0 ${width} ${height}`);
      setError(false);
    } catch {
      setError(true);
    }
  }, [code]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Barcode label"
        className="w-full max-w-sm space-y-3 rounded-lg bg-white p-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Barcode label</h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div ref={label} className="flex flex-col items-center rounded-md border p-3 text-center">
          <div className="name max-w-full truncate text-sm font-bold">{product.name}</div>
          <svg ref={svg} className="h-auto max-w-full" />
          <div className="meta text-[11px] text-slate-600">
            {product.sku}
            {product.weight ? ` • ${product.weight} ${product.weightUnit}` : ""}
          </div>
        </div>
        {error && (
          <p className="text-xs text-red-600">
            This code has characters a barcode cannot hold. Use letters and digits.
          </p>
        )}
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-600" htmlFor="label-copies">
            Copies
          </label>
          <Input
            id="label-copies"
            type="number"
            min={1}
            max={500}
            className="h-8 w-20"
            value={copies}
            onChange={(e) => setCopies(e.target.value)}
          />
          <Button
            size="sm"
            className="ml-auto"
            disabled={error}
            onClick={() =>
              printLabels(
                Array<string>(Math.min(500, Math.max(1, Number(copies) || 1))).fill(
                  label.current!.innerHTML
                )
              )
            }
          >
            <Printer className="h-3.5 w-3.5" />
            Print label
          </Button>
        </div>
      </div>
    </div>
  );
}
