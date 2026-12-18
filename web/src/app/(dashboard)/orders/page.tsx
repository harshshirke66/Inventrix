"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Plus,
  Route,
  Trash2,
  XCircle,
} from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState } from "@/components/ui/page-header";

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  availableStock: number;
}

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  status: string;
  createdAt: string;
  warehouse: { code: string; name: string };
  items: Array<{
    id: string;
    requestedQty: number;
    reservedQty: number;
    pickedQty: number;
    product: { sku: string; name: string };
  }>;
  pickingTasks: Array<{
    id: string;
    quantity: number;
    pickedQty: number;
    sequenceOrder: number;
    status: string;
    product: { sku: string; name: string };
    location: { code: string };
  }>;
}

const STATUS_TABS = ["ALL", "RESERVED", "PICKING", "PICKED", "COMPLETED", "CANCELLED"] as const;

const STATUS_LABEL: Record<string, string> = {
  ALL: "All",
  RESERVED: "To pick",
  PICKING: "Picking",
  PICKED: "Ready to send",
  COMPLETED: "Sent",
  CANCELLED: "Cancelled",
};

const HOW = [
  ["Create order", "Stock is held for the customer"],
  ["Pick items", "Follow the bins in order"],
  ["Send it", "Stock goes down"],
];

const FIELD =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

export default function OrdersPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>("ALL");
  const [customerName, setCustomerName] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState<Array<{ productId: string; quantity: string }>>([
    { productId: "", quantity: "1" },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [routeNotice, setRouteNotice] = useState<string | null>(null);

  const { data: productsData } = useQuery({
    queryKey: ["products-options"],
    queryFn: () => apiFetch<{ products: ProductOption[] }>("/api/products?pageSize=100"),
  });

  const { data: warehousesData } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => apiFetch<{ warehouses: WarehouseOption[] }>("/api/warehouses"),
  });

  const { data: ordersData, isLoading } = useQuery({
    queryKey: ["orders"],
    queryFn: () => apiFetch<{ orders: OrderRecord[] }>("/api/orders"),
  });

  const createOrder = useMutation({
    mutationFn: () =>
      apiFetch("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          customerName,
          warehouseId,
          items: lines
            .filter((l) => l.productId)
            .map((l) => ({ productId: l.productId, quantity: Number(l.quantity) })),
        }),
      }),
    onSuccess: () => {
      setCustomerName("");
      setLines([{ productId: "", quantity: "1" }]);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
    onError: (err) => setError(err instanceof ApiClientError ? err.message : "Failed to create order"),
  });

  const optimizeRoute = useMutation({
    mutationFn: (orderId: string) =>
      apiFetch<{ solver: string; totalDistanceUnits: number | null }>(
        `/api/orders/${orderId}/optimize-route`,
        { method: "POST" }
      ),
    onSuccess: (res) => {
      setRouteNotice(
        `Route optimized via ${res.solver}${
          res.totalDistanceUnits !== null ? ` (distance score: ${res.totalDistanceUnits})` : ""
        }`
      );
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const confirmTask = useMutation({
    mutationFn: (payload: { taskId: string; pickedQty: number }) =>
      apiFetch(`/api/picking/${payload.taskId}/confirm`, {
        method: "POST",
        body: JSON.stringify({ pickedQty: payload.pickedQty }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
  });

  const updateOrder = useMutation({
    mutationFn: (payload: { orderId: string; action: "complete" | "cancel" }) =>
      apiFetch(`/api/orders/${payload.orderId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: payload.action }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["orders"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });

  const filteredOrders =
    ordersData?.orders.filter((o) => statusFilter === "ALL" || o.status === statusFilter) ?? [];
  const countOf = (status: string) =>
    ordersData?.orders.filter((o) => status === "ALL" || o.status === status).length ?? 0;
  const stockOf = (productId: string) =>
    productsData?.products.find((p) => p.id === productId)?.availableStock;
  const short = lines.some((l) => l.productId && Number(l.quantity) > (stockOf(l.productId) ?? 0));
  const actionError = [optimizeRoute, confirmTask, updateOrder].find((m) => m.error)?.error?.message;
  const setLine = (index: number, change: { productId?: string; quantity?: string }) =>
    setLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...change } : l)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Orders"
        description="Goods going out: take an order, pick it from the shelves and send it."
      />

      <ol className="grid gap-3 sm:grid-cols-3">
        {HOW.map(([title, text], index) => (
          <li key={title} className="flex items-center gap-3 rounded-xl border bg-card p-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
              {index + 1}
            </span>
            <span>
              <span className="block text-sm font-semibold text-slate-900">{title}</span>
              <span className="text-xs text-slate-500">{text}</span>
            </span>
          </li>
        ))}
      </ol>

      <Card>
        <CardContent className="p-6">
          <p className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
            <ClipboardList className="h-5 w-5 text-primary" />
            New customer order
          </p>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createOrder.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-xs font-medium text-slate-600">
                Customer name
                <Input
                  className="mt-1 h-11"
                  placeholder="Who is ordering?"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  required
                />
              </label>
              <label className="text-xs font-medium text-slate-600">
                Send from
                <select className={cn(FIELD, "mt-1")} value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)} required>
                  <option value="">Choose a warehouse</option>
                  {warehousesData?.warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.code})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-600">Products</p>
              {lines.map((line, idx) => {
                const stock = stockOf(line.productId);
                const over = stock !== undefined && Number(line.quantity) > stock;
                return (
                  <div key={idx}>
                    <div className="flex items-center gap-2">
                      <select className={cn(FIELD, "flex-1")} value={line.productId} onChange={(e) => setLine(idx, { productId: e.target.value })} required>
                        <option value="">Choose a product</option>
                        {productsData?.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.sku}) - {p.availableStock} in stock
                          </option>
                        ))}
                      </select>
                      <Input
                        type="number"
                        min={1}
                        aria-label="Quantity"
                        className={cn("h-11 w-28", over && "border-red-400")}
                        value={line.quantity}
                        onChange={(e) => setLine(idx, { quantity: e.target.value })}
                        required
                      />
                      {lines.length > 1 && (
                        <Button type="button" variant="ghost" size="sm" aria-label="Remove product" onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}>
                          <Trash2 className="h-4 w-4 text-slate-500" />
                        </Button>
                      )}
                    </div>
                    {over && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {stock ? `Only ${stock} in stock.` : "No stock yet. Receive it in Inventory first."}
                      </p>
                    )}
                  </div>
                );
              })}
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((prev) => [...prev, { productId: "", quantity: "1" }])}>
                <Plus className="h-3.5 w-3.5" />
                Add product
              </Button>
            </div>

            <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={createOrder.isPending || short}>
              {createOrder.isPending ? "Creating..." : "Create order"}
            </Button>
          </form>
          {error && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        </CardContent>
      </Card>

      {routeNotice && (
        <p className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {routeNotice}
        </p>
      )}
      {actionError && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{actionError}</p>}

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            aria-pressed={statusFilter === tab}
            onClick={() => setStatusFilter(tab)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-xs font-medium",
              statusFilter === tab ? "border-navy bg-navy text-white" : "bg-card text-slate-600 hover:bg-slate-50"
            )}
          >
            {STATUS_LABEL[tab]} · {countOf(tab)}
          </button>
        ))}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        {isLoading ? (
          <div className="h-32 animate-pulse rounded-xl bg-slate-100 xl:col-span-2" />
        ) : !filteredOrders.length ? (
          <div className="xl:col-span-2">
            <EmptyState icon={ClipboardList} title="No orders here" description="Create one above or choose another filter." />
          </div>
        ) : (
          filteredOrders.map((order) => {
            const total = order.pickingTasks.reduce((n, t) => n + t.quantity, 0);
            const picked = order.pickingTasks.reduce((n, t) => n + t.pickedQty, 0);
            const open = order.status !== "COMPLETED" && order.status !== "CANCELLED";
            return (
              <Card key={order.id} className="overflow-hidden">
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-semibold text-slate-900">{order.customerName}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{order.orderNumber}</span> · from {order.warehouse.name}
                      </p>
                    </div>
                    <Badge variant={order.status === "COMPLETED" ? "success" : order.status === "CANCELLED" ? "destructive" : "warning"}>
                      {STATUS_LABEL[order.status] ?? order.status}
                    </Badge>
                  </div>

                  <div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${total ? (picked / total) * 100 : 0}%` }} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {picked} of {total} picked
                    </p>
                  </div>

                  <div className="space-y-2">
                    {order.pickingTasks.map((task) => {
                      const done = task.status === "COMPLETED";
                      return (
                        <div key={task.id} className={cn("flex items-center gap-3 rounded-xl border p-3", done && "border-emerald-200 bg-emerald-50/60")}>
                          <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold", done ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-600")}>
                            {done ? <Check className="h-3.5 w-3.5" /> : task.sequenceOrder}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">
                              {task.quantity} × {task.product.name}
                            </p>
                            <p className="flex items-center gap-1 text-xs text-slate-500">
                              <MapPin className="h-3 w-3" />
                              Bin <span className="font-mono font-semibold">{task.location.code}</span>
                            </p>
                          </div>
                          {!done && open && (
                            <Button size="sm" variant="outline" disabled={confirmTask.isPending} onClick={() => confirmTask.mutate({ taskId: task.id, pickedQty: task.quantity })}>
                              Mark picked
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {open && (
                    <div className="flex flex-wrap gap-2 border-t pt-4">
                      {order.status === "PICKED" ? (
                        <Button size="sm" onClick={() => updateOrder.mutate({ orderId: order.id, action: "complete" })}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Send order
                        </Button>
                      ) : (
                        <>
                          <Button size="sm" variant="outline" onClick={() => optimizeRoute.mutate(order.id)}>
                            <Route className="h-3.5 w-3.5" />
                            Shortest route
                          </Button>
                          <Button size="sm" variant="ghost" className="ml-auto text-red-600" onClick={() => updateOrder.mutate({ orderId: order.id, action: "cancel" })}>
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel order
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
