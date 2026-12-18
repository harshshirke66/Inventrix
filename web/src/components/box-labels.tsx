"use client";

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import JsBarcode from "jsbarcode";
import { Printer, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { printLabels } from "@/components/barcode-label";

export interface BoxRow {
  code: string;
  quantity: number;
  removedAt?: string | null;
  product?: { name: string; sku: string; unitOfMeasure: string };
  location?: { code: string; warehouse: { id: string; code: string; name: string } };
  scannedAt?: string | null;
}

/** One printable label. Built as DOM so that product names are escaped. */
function label(box: BoxRow, name: string, unit: string): string {
  const holder = document.createElement("div");
  const line = (className: string, text: string) => {
    const el = holder.appendChild(document.createElement("div"));
    el.className = className;
    el.textContent = text;
  };
  line("name", name);
  const svg = holder.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
  JsBarcode(svg, box.code, { format: "CODE128", height: 50, width: 2, fontSize: 16, margin: 4 });
  const [width, height] = ["width", "height"].map((a) => parseFloat(svg.getAttribute(a)!));
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  line("meta", `${box.quantity} ${unit} in this box`);
  return holder.innerHTML;
}

function draw(svg: SVGSVGElement | null, code: string) {
  if (svg) JsBarcode(svg, code, { format: "CODE128", height: 40, width: 1.5, fontSize: 14, margin: 2 });
}

/** The boxes of a product: freshly made ones when given, otherwise all still in stock. */
export function BoxLabels({
  product,
  created,
  onClose,
}: {
  product: { id: string; name: string; unitOfMeasure: string };
  created?: BoxRow[];
  onClose: () => void;
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["boxes", product.id],
    refetchInterval: 15_000,
    enabled: !created,
    queryFn: () => apiFetch<{ boxes: BoxRow[] }>(`/api/boxes?productId=${product.id}`),
  });
  const boxes = created ?? data?.boxes ?? [];

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);

  const print = (list: BoxRow[]) =>
    printLabels(list.map((b) => label(b, product.name, product.unitOfMeasure)));

  return (
    <div className="fixed inset-0 z-50 !m-0 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Box codes"
        className="flex max-h-full w-full max-w-md flex-col gap-3 rounded-lg bg-white p-4 shadow-xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {created ? `${boxes.length} new box barcodes` : "Boxes in stock"}
            </h2>
            <p className="text-xs text-slate-500">{product.name}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {error && <p className="text-xs text-red-600">{error.message}</p>}
        {!boxes.length ? (
          <p className="text-xs text-slate-500">
            {isLoading
              ? "Loading..."
              : "No box barcodes yet. They are made when stock is added."}
          </p>
        ) : (
          <ul className="min-h-0 divide-y overflow-y-auto text-xs">
            {boxes.map((box) => (
              <li key={box.code} className="flex items-center justify-between gap-2 py-1.5">
                <svg ref={(el) => draw(el, box.code)} className="max-w-[55%]" aria-label={box.code} />
                <span className="ml-auto tabular-nums text-slate-600">
                  {box.quantity} {product.unitOfMeasure}
                  {box.location ? ` • ${box.location.warehouse.code} / ${box.location.code}` : ""}
                  {box.scannedAt && <span className="text-green-700"> • ✓ Checked in</span>}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => print([box])}
                  aria-label={`Print ${box.code}`}
                >
                  <Printer className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {boxes.length > 0 && (
          <Button onClick={() => print(boxes)}>
            <Printer className="h-4 w-4" />
            Print all {boxes.length} labels
          </Button>
        )}
      </div>
    </div>
  );
}
