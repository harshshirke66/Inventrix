"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Package,
  ShoppingCart,
  Truck,
  Warehouse,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/page-header";
import { apiFetch } from "@/lib/api-client";
import { cn } from "@/lib/utils";

interface DashboardMetricsResponse {
  archivedUnits: number;
  metrics: {
    totalProducts: number;
    totalUnits: number;
    lowStockProducts: number;
    outOfStockProducts: number;
    activeSuppliers: number;
    warehouseUtilizationPct: number;
  };
  stockByCategory: Array<{ products: number; category: string; units: number }>;
  recentTransactions: Array<{
    id: string;
    type: string;
    quantity: number;
    previousQty: number;
    newQty: number;
    createdAt: string;
    product: { sku: string; name: string };
    warehouse: { code: string };
    performedBy: { name: string } | null;
  }>;
  alerts: Array<{
    id: string;
    type: string;
    title: string;
    message: string;
    createdAt: string;
  }>;
}

/** A grey block where something is still on its way. */
const Skeleton = ({ className }: { className: string }) => (
  <div className={cn("animate-pulse rounded-lg bg-slate-100", className)} />
);

const when = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

const MOVES: Record<string, string> = {
  INWARD: "bg-emerald-50 text-emerald-700",
  OUTWARD: "bg-red-50 text-red-700",
};

const TONES = [
  { chip: "bg-red-50 text-red-600", bar: "bg-red-500" },
  { chip: "bg-blue-50 text-blue-600", bar: "bg-blue-500" },
  { chip: "bg-emerald-50 text-emerald-600", bar: "bg-emerald-500" },
  { chip: "bg-amber-50 text-amber-600", bar: "bg-amber-500" },
  { chip: "bg-violet-50 text-violet-600", bar: "bg-violet-500" },
];

export default function OperationsOverviewPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["dashboard-metrics"],
    queryFn: () => apiFetch<DashboardMetricsResponse>("/api/dashboard/metrics"),
    refetchInterval: 30_000,
  });

  const m = data?.metrics;
  const low = m?.lowStockProducts ?? 0;
  const out = m?.outOfStockProducts ?? 0;
  const used = m?.warehouseUtilizationPct ?? 0;
  const count = (value: number | undefined) => (value ?? 0).toLocaleString("en-IN");

  const kpis = [
    { label: "Products", value: count(m?.totalProducts), hint: "in your catalogue", icon: Package, href: "/products", chip: "bg-slate-100 text-slate-700" },
    { label: "Units in stock", value: count(m?.totalUnits), hint: "across all warehouses", icon: Boxes, href: "/inventory", chip: "bg-blue-50 text-blue-600" },
    { label: "Low stock", value: count(low), hint: low ? "need reordering" : "all above minimum", icon: AlertTriangle, href: "/products", chip: "bg-amber-50 text-amber-600" },
    { label: "Out of stock", value: count(out), hint: out ? "nothing left to pick" : "nothing has run out", icon: XCircle, href: "/products", chip: "bg-red-50 text-red-600" },
    { label: "Space used", value: `${used}%`, hint: "of bin capacity", icon: Warehouse, href: "/warehouses", chip: "bg-violet-50 text-violet-600" },
    { label: "Vendors", value: count(m?.activeSuppliers), hint: "active suppliers", icon: Truck, href: "/suppliers", chip: "bg-emerald-50 text-emerald-600" },
  ];

  const actions = [
    { label: "Move stock", href: "/inventory", icon: ArrowLeftRight },
    { label: "Order from vendor", href: "/suppliers", icon: ShoppingCart },
  ];

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl border bg-gradient-to-r from-white via-white to-red-50 px-6 py-6 shadow-sm">
        <div className="absolute -right-16 -top-24 h-72 w-72 rounded-full border-[28px] border-primary/5" />
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Operations Overview</h1>
            <p className="mt-1 text-sm text-slate-500">
              {isLoading
                ? "Getting today's numbers..."
                : low || out
                  ? `${low} product(s) running low, ${out} out of stock.`
                  : "Stock levels are healthy."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {actions.map((action, index) => (
              <Link
                key={action.label}
                href={action.href}
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition",
                  index === 0 ? "bg-primary text-white hover:bg-primary/90" : "border bg-white text-slate-700 hover:bg-slate-50"
                )}
              >
                <action.icon className="h-4 w-4" />
                {action.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not load the dashboard. Check your connection and refresh.
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        {kpis.map((kpi) => (
          <Link key={kpi.label} href={kpi.href} className="group block">
            <Card className="h-full p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-md">
              <div className="flex items-center justify-between">
                <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl", kpi.chip)}>
                  <kpi.icon className="h-5 w-5" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-slate-300 group-hover:text-primary" />
              </div>
              {isLoading ? (
                <Skeleton className="mt-4 h-8 w-20" />
              ) : (
                <p className="mt-4 text-3xl font-bold tabular-nums text-slate-900">{kpi.value}</p>
              )}
              <p className="mt-1 text-sm font-medium text-slate-700">{kpi.label}</p>
              <p className="text-xs text-slate-400">{kpi.hint}</p>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Stock by category</CardTitle>
            <CardDescription>Units on hand in each product category</CardDescription>
          </CardHeader>
          <CardContent className="flex h-72 flex-col gap-3">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !data?.stockByCategory.length ? (
              <EmptyState icon={Boxes} title="No products yet" description="Add a product to see it here." />
            ) : (
              <>
                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {[...data.stockByCategory]
                    .sort((a, b) => b.units - a.units)
                    .map((row, index) => {
                      const share = m?.totalUnits ? Math.round((row.units / m.totalUnits) * 100) : 0;
                      const tone = TONES[index % TONES.length]!;
                      return (
                        <div key={row.category} className="flex items-center gap-4 rounded-2xl border p-4">
                          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${tone.chip}`}>
                            <Boxes className="h-6 w-6" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-base font-semibold text-slate-900">{row.category}</p>
                            <p className="text-xs text-slate-500">
                              {row.products} {row.products === 1 ? "product" : "products"}
                              {row.units > 0 && ` · ${share}% of all stock`}
                            </p>
                            {row.units > 0 && (
                              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                                <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${share}%` }} />
                              </div>
                            )}
                          </div>
                          {row.units > 0 ? (
                            <p className="text-right">
                              <span className="block text-3xl font-bold leading-none tabular-nums text-slate-900">
                                {row.units.toLocaleString("en-IN")}
                              </span>
                              <span className="text-xs text-slate-500">units</span>
                            </p>
                          ) : (
                            <Link
                              href="/inventory"
                              className="shrink-0 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white hover:bg-primary/90"
                            >
                              Add stock
                            </Link>
                          )}
                        </div>
                      );
                    })}
                </div>
                {Boolean(data.archivedUnits) && (
                  <p className="flex items-center gap-2 border-t pt-3 text-xs text-slate-500">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />
                    {data.archivedUnits} units of archived products are still in your bins (not counted).
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Needs attention</CardTitle>
            <CardDescription>Alerts raised in your warehouse</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : !data?.alerts.length ? (
              <EmptyState icon={CheckCircle2} title="All clear" description="Nothing needs you right now." />
            ) : (
              <div className="h-full space-y-2 overflow-y-auto pr-1">
                {data.alerts.map((alert) => (
                  <div key={alert.id} className="flex gap-3 rounded-xl border p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      <AlertTriangle className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{alert.title}</p>
                      <p className="text-xs text-slate-500">{alert.message}</p>
                      <p className="mt-0.5 text-[11px] text-slate-400">{when(alert.createdAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent stock movements</CardTitle>
            <CardDescription>The latest entries in the stock ledger</CardDescription>
          </div>
          <Link href="/inventory" className="text-sm font-semibold text-primary hover:underline">
            View all
          </Link>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-10 w-full" />
              ))}
            </div>
          ) : !data?.recentTransactions.length ? (
            <EmptyState icon={ArrowLeftRight} title="No movements yet" description="Stock you receive, send or move appears here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-400">
                  <tr className="border-b">
                    {["Movement", "Product", "Warehouse", "Quantity", "Stock after", "By", "When"].map((head) => (
                      <th key={head} className="py-2 pr-4 font-medium">{head}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", MOVES[tx.type] ?? "bg-slate-100 text-slate-600")}>
                          {tx.type === "INWARD" ? <ArrowDownLeft className="h-3 w-3" /> : tx.type === "OUTWARD" ? <ArrowUpRight className="h-3 w-3" /> : <ArrowLeftRight className="h-3 w-3" />}
                          {tx.type.charAt(0) + tx.type.slice(1).toLowerCase()}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <span className="block font-medium text-slate-900">{tx.product.name}</span>
                        <span className="font-mono text-xs text-slate-400">{tx.product.sku}</span>
                      </td>
                      <td className="py-3 pr-4 text-slate-600">{tx.warehouse.code}</td>
                      <td className="py-3 pr-4 font-semibold tabular-nums">{tx.quantity}</td>
                      <td className="py-3 pr-4 tabular-nums text-slate-600">{tx.previousQty} → {tx.newQty}</td>
                      <td className="py-3 pr-4 text-slate-500">{tx.performedBy?.name ?? "System"}</td>
                      <td className="whitespace-nowrap py-3 text-slate-400">{when(tx.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
