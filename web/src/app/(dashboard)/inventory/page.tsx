"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Boxes,
  History,
  MapPin,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Tags,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState, Loading } from "@/components/ui/page-header";
import { BoxLabels, type BoxRow } from "@/components/box-labels";
import { StockDialog, type StockAction, type StockProduct } from "@/components/stock-dialog";

interface TransactionRow {
  id: string;
  type: string;
  quantity: number;
  previousQty: number;
  newQty: number;
  reason: string | null;
  createdAt: string;
  product: { sku: string; name: string };
  warehouse: { code: string };
  fromLocation: { code: string } | null;
  toLocation: { code: string } | null;
  performedBy: { name: string } | null;
}

/** Every product, so the counts and search cover the whole catalogue. */
async function fetchAllProducts() {
  const all: StockProduct[] = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const res = await apiFetch<{ products: StockProduct[]; pagination: { totalPages: number } }>(
      `/api/products?pageSize=100&page=${page}`
    );
    all.push(...res.products);
    pages = res.pagination.totalPages;
  }
  return all;
}

type Status = "ok" | "low" | "out" | "new";

function statusOf(p: StockProduct): Status {
  if (!p.inventory.length) return "new";
  if (p.availableStock <= 0) return "out";
  return p.availableStock <= p.minStockLevel ? "low" : "ok";
}

const STATUS = {
  ok: { label: "In stock", badge: "success" },
  low: { label: "Low stock", badge: "warning" },
  out: { label: "Out of stock", badge: "destructive" },
  new: { label: "Stock not added", badge: "outline" },
} as const;

const FILTERS: Array<{ id: Status | "all"; label: string }> = [
  { id: "all", label: "All products" },
  { id: "ok", label: "In stock" },
  { id: "low", label: "Low stock" },
  { id: "out", label: "Out of stock" },
  { id: "new", label: "Stock not added" },
];

function movement(t: TransactionRow) {
  if (t.type === "TRANSFER") return `Moved ${t.quantity}`;
  if (t.type === "ADJUSTMENT") return `Count corrected: ${t.previousQty} → ${t.newQty}`;
  const added = t.newQty > t.previousQty;
  return `${added ? "Added" : "Removed"} ${t.quantity} (${t.previousQty} → ${t.newQty})`;
}

/** Quantity per warehouse; which bin it sits in is left to the floor map for now. */
function byWarehouse(product: StockProduct) {
  const totals = new Map<string, { id: string; code: string; quantity: number }>();
  for (const { quantity, location } of product.inventory) {
    if (quantity <= 0) continue;
    const { id, code } = location.warehouse;
    totals.set(id, { id, code, quantity: (totals.get(id)?.quantity ?? 0) + quantity });
  }
  return [...totals.values()];
}

export default function InventoryPage() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Status | "all">("all");
  const [open, setOpen] = useState<{ product: StockProduct; action: StockAction } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [labels, setLabels] = useState<{ product: StockProduct; created?: BoxRow[] } | null>(null);

  const { data: products, isLoading } = useQuery({
    refetchInterval: 30_000,
    queryKey: ["products", "all-stock"],
    queryFn: fetchAllProducts,
  });
  const { data: txData, isLoading: loadingTx } = useQuery({
    queryKey: ["inventory-transactions"],
    queryFn: () => apiFetch<{ transactions: TransactionRow[] }>("/api/inventory/transactions"),
  });

  // Box codes end in a running number, e.g. SKU-123456-0007.
  const boxCode = /-\d{4,}$/.test(search.trim()) ? search.trim().toUpperCase() : "";
  const { data: boxData } = useQuery({
    queryKey: ["boxes", "code", boxCode],
    enabled: Boolean(boxCode),
    queryFn: () =>
      apiFetch<{ boxes: BoxRow[] }>(`/api/boxes?code=${encodeURIComponent(boxCode)}`),
  });
  const box = boxCode ? boxData?.boxes[0] : undefined;

  const count = (id: Status | "all") =>
    (products ?? []).filter((p) => id === "all" || statusOf(p) === id).length;
  const query = search.trim().toLowerCase();
  const shown = (products ?? []).filter(
    (p) =>
      (filter === "all" || statusOf(p) === filter) &&
      (!query ||
        query.startsWith(`${p.sku.toLowerCase()}-`) ||
        [p.name, p.sku, p.barcode ?? ""].some((v) => v.toLowerCase().includes(query)))
  );

  function start(product: StockProduct, action: StockAction) {
    setDone(null);
    setOpen({ product, action });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="See how much of each product you have, and add, remove or move it."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-lg border bg-white p-3 text-left transition-colors hover:border-primary ${
              filter === f.id ? "border-primary ring-1 ring-primary" : ""
            }`}
          >
            <div className="text-2xl font-semibold tabular-nums text-slate-900">{count(f.id)}</div>
            <div className="text-xs text-slate-500">{f.label}</div>
          </button>
        ))}
      </div>

      {done && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {done}
        </p>
      )}

      <Card>
        <CardHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search by name or SKU, or scan a barcode..."
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search products"
            />
          </div>
        </CardHeader>
        <CardContent>
          {box && (
            <div className="mb-3 rounded-md border border-primary bg-slate-50 p-3 text-xs">
              <p className="font-mono font-semibold text-slate-900">{box.code}</p>
              <p className="text-slate-700">
                {box.product?.name} • {box.quantity} {box.product?.unitOfMeasure} •{" "}
                {box.removedAt
                  ? `Left stock on ${new Date(box.removedAt).toLocaleString()}`
                  : `Should be in ${box.location?.warehouse.code} / ${box.location?.code}`}
              </p>
            </div>
          )}
          {isLoading ? (
            <p className="py-6 text-center text-xs text-slate-500">Loading stock...</p>
          ) : !shown.length ? (
            <EmptyState
              icon={Boxes}
              title={products?.length ? "Nothing matches" : "No products yet"}
              description={
                products?.length
                  ? "Try another search or filter."
                  : "Add a product on the Products page first, then put its stock here."
              }
            />
          ) : (
            <ul className="divide-y">
              {shown.map((p) => {
                const status = statusOf(p);
                const held = p.inventory.filter((i) => i.quantity > 0);
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt="" className="h-12 w-12 rounded border object-cover" />
                    ) : (
                      <span className="flex h-12 w-12 items-center justify-center rounded border bg-slate-50">
                        <Package className="h-5 w-5 text-slate-400" />
                      </span>
                    )}
                    <div className="min-w-40 flex-1">
                      <div className="text-sm font-medium text-slate-900">{p.name}</div>
                      <div className="font-mono text-xs text-slate-500">{p.sku}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {byWarehouse(p).map((w) => (
                          <Link
                            key={w.id}
                            href={`/warehouses?warehouse=${w.id}&find=${encodeURIComponent(p.sku)}`}
                            title="Show on map"
                            className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-accent"
                          >
                            <MapPin className="h-3 w-3" />
                            {w.code}: {w.quantity}
                          </Link>
                        ))}
                      </div>
                    </div>
                    <div className="w-28 text-right">
                      <div className="text-xl font-semibold tabular-nums text-slate-900">
                        {p.totalStock}
                        <span className="ml-1 text-xs font-normal text-slate-500">
                          {p.unitOfMeasure}
                        </span>
                      </div>
                      {p.reservedStock > 0 && (
                        <div className="text-[11px] text-slate-500">{p.reservedStock} reserved</div>
                      )}
                      <Badge variant={STATUS[status].badge}>{STATUS[status].label}</Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button size="sm" onClick={() => start(p, "INWARD")}>
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!held.length}
                        onClick={() => start(p, "OUTWARD")}
                      >
                        <Minus className="h-3.5 w-3.5" />
                        Remove
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!held.length}
                        onClick={() => start(p, "TRANSFER")}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                        Move
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!held.length}
                        onClick={() => start(p, "ADJUSTMENT")}
                        title="Correct the count"
                        aria-label={`Correct the count of ${p.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setLabels({ product: p })}
                        title="Box codes and labels"
                        aria-label={`Box codes of ${p.name}`}
                      >
                        <Tags className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" />
            Recent activity
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loadingTx ? (
<Loading />
) : !txData?.transactions.length ? (
            <p className="text-xs text-slate-500">Nothing yet. Stock changes will be listed here.</p>
          ) : (
            <ul className="max-h-96 divide-y overflow-y-auto text-xs">
              {txData.transactions.map((t) => (
                <li key={t.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <div>
                    <span className="font-medium text-slate-900">{t.product.name}</span>{" "}
                    <span className="text-slate-700">{movement(t)}</span>
                    {t.reason && <span className="text-slate-500"> — {t.reason}</span>}
                  </div>
                  <div className="text-slate-500">
                    {t.warehouse.code} • {t.performedBy?.name ?? "System"} •{" "}
                    {new Date(t.createdAt).toLocaleString()}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {open && (
        <StockDialog
          product={open.product}
          action={open.action}
          onClose={() => setOpen(null)}
          onDone={(message, boxes, unit) => {
            if (boxes.length) {
              setLabels({ product: { ...open.product, unitOfMeasure: unit }, created: boxes });
            }
            setOpen(null);
            setDone(message);
          }}
        />
      )}
      {labels && (
        <BoxLabels
          product={labels.product}
          created={labels.created}
          onClose={() => setLabels(null)}
        />
      )}
    </div>
  );
}
