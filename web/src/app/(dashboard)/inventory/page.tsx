"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  CheckCircle2,
  PackagePlus,
  XCircle,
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
import { cn } from "@/lib/utils";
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

const FILTERS = [
  { id: "all", label: "All products", icon: Boxes, chip: "bg-slate-100 text-slate-700" },
  { id: "ok", label: "In stock", icon: CheckCircle2, chip: "bg-emerald-50 text-emerald-600" },
  { id: "low", label: "Low stock", icon: AlertTriangle, chip: "bg-amber-50 text-amber-600" },
  { id: "out", label: "Out of stock", icon: XCircle, chip: "bg-red-50 text-red-600" },
  { id: "new", label: "Stock not added", icon: PackagePlus, chip: "bg-blue-50 text-blue-600" },
] as const;

/** The icon and colour of one line of history. */
function look(t: TransactionRow) {
  if (t.type === "TRANSFER") return { icon: ArrowLeftRight, chip: "bg-blue-50 text-blue-600" };
  if (t.type === "ADJUSTMENT") return { icon: Pencil, chip: "bg-amber-50 text-amber-600" };
  return t.newQty > t.previousQty
    ? { icon: Plus, chip: "bg-emerald-50 text-emerald-600" }
    : { icon: Minus, chip: "bg-red-50 text-red-600" };
}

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

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={cn(
              "flex items-center gap-3 rounded-2xl border bg-card p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md",
              filter === f.id && "border-primary ring-2 ring-primary/30"
            )}
          >
            <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", f.chip)}>
              <f.icon className="h-6 w-6" />
            </span>
            <span>
              <span className="block text-3xl font-bold leading-none tabular-nums text-slate-900">
                {count(f.id)}
              </span>
              <span className="text-xs font-medium text-slate-500">{f.label}</span>
            </span>
          </button>
        ))}
      </div>

      {done && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          {done}
        </p>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
        <Input
          placeholder="Search by name or SKU, or scan a barcode..."
          className="h-12 rounded-xl pl-12 text-base"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search products"
        />
      </div>

      {box && (
        <div className="rounded-xl border border-primary bg-card p-4 text-sm">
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
        <Loading />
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
        <div className="grid gap-4 2xl:grid-cols-2">
          {shown.map((p) => {
            const status = statusOf(p);
            const held = p.inventory.filter((i) => i.quantity > 0);
            return (
              <Card key={p.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-5 p-5">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imageUrl} alt="" className="h-28 w-28 rounded-xl border bg-slate-50 object-contain p-1" />
                  ) : (
                    <span className="flex h-28 w-28 items-center justify-center rounded-xl border bg-slate-50">
                      <Package className="h-10 w-10 text-slate-300" />
                    </span>
                  )}
                  <div className="min-w-44 flex-1 space-y-1.5">
                    <p className="text-xl font-bold capitalize text-slate-900">{p.name}</p>
                    <p className="font-mono text-sm text-slate-500">{p.sku}</p>
                    <Badge variant={STATUS[status].badge}>{STATUS[status].label}</Badge>
                    <div className="flex flex-wrap gap-1.5">
                      {byWarehouse(p).map((w) => (
                        <Link
                          key={w.id}
                          href={`/warehouses?warehouse=${w.id}&find=${encodeURIComponent(p.sku)}`}
                          title="Show on map"
                          className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium text-slate-700 hover:border-primary hover:text-primary"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          {w.code}: {w.quantity}
                        </Link>
                      ))}
                    </div>
                  </div>
                  <div className="min-w-32 rounded-xl bg-slate-50 px-5 py-3 text-center">
                    <p className="text-4xl font-bold tabular-nums text-slate-900">{p.totalStock}</p>
                    <p className="text-xs font-medium text-slate-500">{p.unitOfMeasure} in stock</p>
                    {p.reservedStock > 0 && (
                      <p className="text-xs text-amber-700">{p.reservedStock} reserved</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t bg-slate-50/60 px-5 py-3">
                  <Button onClick={() => start(p, "INWARD")}>
                    <Plus className="h-4 w-4" />
                    Add stock
                  </Button>
                  <Button variant="outline" disabled={!held.length} onClick={() => start(p, "OUTWARD")}>
                    <Minus className="h-4 w-4" />
                    Remove
                  </Button>
                  <Button variant="outline" disabled={!held.length} onClick={() => start(p, "TRANSFER")}>
                    <ArrowLeftRight className="h-4 w-4" />
                    Move
                  </Button>
                  <div className="ml-auto flex gap-1">
                    <Button variant="ghost" size="sm" disabled={!held.length} onClick={() => start(p, "ADJUSTMENT")}>
                      <Pencil className="h-3.5 w-3.5" />
                      Correct count
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setLabels({ product: p })}>
                      <Tags className="h-3.5 w-3.5" />
                      Labels
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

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
            <ul className="max-h-96 space-y-2 overflow-y-auto pr-1">
              {txData.transactions.map((t) => {
                const { icon: Icon, chip } = look(t);
                return (
                  <li key={t.id} className="flex items-center gap-3 rounded-xl border p-3">
                    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", chip)}>
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{t.product.name}</p>
                      <p className="text-xs text-slate-600">
                        {movement(t)}
                        {t.reason && ` — ${t.reason}`}
                      </p>
                    </div>
                    <div className="text-right text-xs text-slate-500">
                      <p className="font-medium text-slate-700">{t.warehouse.code}</p>
                      <p>{t.performedBy?.name ?? "System"}</p>
                      <p>{new Date(t.createdAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p>
                    </div>
                  </li>
                );
              })}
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
