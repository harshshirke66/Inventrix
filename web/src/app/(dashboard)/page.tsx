"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Package,
  Boxes,
  AlertTriangle,
  XCircle,
  Warehouse,
  Truck,
  ArrowLeftRight,
  Database,
  Cpu,
  PhoneCall,
  ArrowUpRight,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState, Loading } from "@/components/ui/page-header";
import { apiFetch } from "@/lib/api-client";

interface HealthResponse {
  status: "healthy" | "degraded";
  integrations: {
    database: "connected" | "unavailable";
    aiService: "connected" | "unavailable";
    voiceProvider: string;
  };
}

interface DashboardMetricsResponse {
  metrics: {
    totalProducts: number;
    totalUnits: number;
    lowStockProducts: number;
    outOfStockProducts: number;
    activeSuppliers: number;
    warehouseUtilizationPct: number;
  };
  stockByCategory: Array<{ category: string; units: number }>;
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

export default function OperationsOverviewPage() {
  const { data: health } = useQuery({
    queryKey: ["system-health"],
    queryFn: () => apiFetch<HealthResponse>("/api/health"),
    refetchInterval: 30000,
  });

  const { data, isLoading, isError } = useQuery({
    queryKey: ["dashboard-metrics"],
    queryFn: () => apiFetch<DashboardMetricsResponse>("/api/dashboard/metrics"),
    refetchInterval: 30_000,
  });

  const m = data?.metrics;

  const kpis = [
    {
      label: "Total Products",
      value: m?.totalProducts ?? 0,
      icon: Package,
      href: "/products",
      tone: "text-slate-900",
    },
    {
      label: "Total Units",
      value: m?.totalUnits ?? 0,
      icon: Boxes,
      href: "/inventory",
      tone: "text-slate-900",
    },
    {
      label: "Low Stock",
      value: m?.lowStockProducts ?? 0,
      icon: AlertTriangle,
      href: "/products",
      tone: (m?.lowStockProducts ?? 0) > 0 ? "text-amber-700" : "text-slate-900",
    },
    {
      label: "Out of Stock",
      value: m?.outOfStockProducts ?? 0,
      icon: XCircle,
      href: "/products",
      tone: (m?.outOfStockProducts ?? 0) > 0 ? "text-red-700" : "text-slate-900",
    },
    {
      label: "Bin Utilization",
      value: `${m?.warehouseUtilizationPct ?? 0}%`,
      icon: Warehouse,
      href: "/warehouses",
      tone: "text-slate-900",
    },
    {
      label: "Active Suppliers",
      value: m?.activeSuppliers ?? 0,
      icon: Truck,
      href: "/suppliers",
      tone: "text-slate-900",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Operations Overview"
        description="Real-time warehouse inventory, stock alerts, and transaction ledger metrics."
        actions={
          <>
            <Badge variant={health?.integrations.database === "connected" ? "success" : "destructive"}>
              <Database className="mr-1 h-3 w-3" />
              DB: {health?.integrations.database ?? "checking"}
            </Badge>
            <Badge variant={health?.integrations.aiService === "connected" ? "success" : "warning"}>
              <Cpu className="mr-1 h-3 w-3" />
              AI: {health?.integrations.aiService ?? "checking"}
            </Badge>
            <Badge variant={health?.integrations.voiceProvider === "simulator" ? "warning" : "success"}>
              <PhoneCall className="mr-1 h-3 w-3" />
              Voice: {health?.integrations.voiceProvider ?? "simulator"}
            </Badge>
          </>
        }
      />

      {isError && (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          Failed to load dashboard metrics. Verify database connection.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link key={kpi.label} href={kpi.href} className="group block">
              <Card className="transition-colors group-hover:border-slate-300">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium text-slate-500">
                    {kpi.label}
                  </CardTitle>
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100 text-slate-500 group-hover:bg-primary/10 group-hover:text-primary">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                </CardHeader>
                <CardContent className="flex items-baseline justify-between">
                  <div className={`text-2xl font-semibold tabular-nums ${kpi.tone}`}>
                    {isLoading ? "—" : kpi.value}
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-slate-300 transition-colors group-hover:text-slate-500" />
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stock Distribution by Category</CardTitle>
            <CardDescription>Live unit counts across active product categories</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {isLoading ? (
<Loading />
) : !data?.stockByCategory.length ? (
              <EmptyState
                icon={Boxes}
                title="No inventory recorded yet"
                description="Register products and record inward stock to visualize category distribution."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.stockByCategory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="category" tick={{ fontSize: 12, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 12, fill: "#64748b" }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "6px",
                      borderColor: "#e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="units" fill="#1e293b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Replenishment & Low-Stock Alerts
            </CardTitle>
            <CardDescription>Triggered automatically when available stock hits threshold</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
<Loading />
) : !data?.alerts.length ? (
              <EmptyState
                icon={AlertTriangle}
                title="No active low-stock alerts"
                description="Products falling below their configured minimum stock level will appear here."
              />
            ) : (
              <div className="max-h-56 space-y-2.5 overflow-y-auto pr-1">
                {data.alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-md border border-amber-200 bg-amber-50/70 p-3"
                  >
                    <div className="text-xs font-semibold text-amber-900">{alert.title}</div>
                    <div className="mt-0.5 text-xs text-amber-800">{alert.message}</div>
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
            <CardTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-primary" />
              Recent Inventory Transactions
            </CardTitle>
            <CardDescription>Immutable audit ledger of stock movements</CardDescription>
          </div>
          <Link href="/inventory" className="text-xs font-medium text-primary hover:underline">
            View full ledger
          </Link>
        </CardHeader>
        <CardContent>
          {isLoading ? (
<Loading />
) : !data?.recentTransactions.length ? (
            <EmptyState
              icon={ArrowLeftRight}
              title="No stock transactions yet"
              description="Inward, outward, adjustment, and transfer operations will appear here."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-xs text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Type</th>
                    <th className="py-2 pr-4 font-medium">Product</th>
                    <th className="py-2 pr-4 font-medium">Warehouse</th>
                    <th className="py-2 pr-4 font-medium">Qty</th>
                    <th className="py-2 pr-4 font-medium">Before → After</th>
                    <th className="py-2 font-medium">Operator</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 pr-4">
                        <Badge variant="outline">{tx.type}</Badge>
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-slate-900">
                        <span className="font-mono text-xs text-slate-500">{tx.product.sku}</span>{" "}
                        {tx.product.name}
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">{tx.warehouse.code}</td>
                      <td className="py-2.5 pr-4 font-medium tabular-nums">{tx.quantity}</td>
                      <td className="py-2.5 pr-4 tabular-nums text-slate-600">
                        {tx.previousQty} → {tx.newQty}
                      </td>
                      <td className="py-2.5 text-slate-500">{tx.performedBy?.name ?? "System"}</td>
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
