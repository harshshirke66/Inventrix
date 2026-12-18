"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Route, CheckCircle2, XCircle, Plus, Trash2 } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders & Picking Optimization"
        description="Create multi-line customer orders, reserve stock atomically, optimize picking paths, and confirm fulfillment."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="h-4 w-4 text-primary" />
            Create Customer Order
          </CardTitle>
          <CardDescription>
            Checks available stock, locks bin inventory, and generates picking tasks.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              createOrder.mutate();
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                placeholder="Customer name"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                required
              />
              <select
                className="h-9 rounded-md border border-input bg-card px-3 text-sm"
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                required
              >
                <option value="">Select Warehouse...</option>
                {warehousesData?.warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} — {w.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    className="h-9 flex-1 rounded-md border border-input bg-card px-3 text-sm"
                    value={line.productId}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, productId: e.target.value } : l))
                      )
                    }
                    required
                  >
                    <option value="">Select Product...</option>
                    {productsData?.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name} (avail: {p.availableStock})
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    min={1}
                    className="w-28"
                    placeholder="Qty"
                    value={line.quantity}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, quantity: e.target.value } : l))
                      )
                    }
                    required
                  />
                  {lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-slate-500" />
                    </Button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLines((prev) => [...prev, { productId: "", quantity: "1" }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Line Item
              </Button>
              <Button type="submit" disabled={createOrder.isPending}>
                Reserve Stock & Create Order
              </Button>
            </div>
          </form>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
          {routeNotice && <p className="mt-2 text-xs text-emerald-700">{routeNotice}</p>}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((tab) => (
          <Button
            key={tab}
            size="sm"
            variant={statusFilter === tab ? "primary" : "outline"}
            onClick={() => setStatusFilter(tab)}
          >
            {tab}
          </Button>
        ))}
      </div>

      <div className="space-y-4">
        {isLoading ? (
          <p className="py-6 text-center text-xs text-slate-500">Loading orders...</p>
        ) : !filteredOrders.length ? (
          <EmptyState
            icon={ClipboardList}
            title="No matching orders"
            description="Create a customer order above or switch status filters."
          />
        ) : (
          filteredOrders.map((order) => (
            <Card key={order.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <CardTitle className="font-mono">{order.orderNumber}</CardTitle>
                    <Badge
                      variant={
                        order.status === "COMPLETED"
                          ? "success"
                          : order.status === "CANCELLED"
                            ? "destructive"
                            : "outline"
                      }
                    >
                      {order.status}
                    </Badge>
                    <Badge variant="secondary">{order.warehouse.code}</Badge>
                  </div>
                  <CardDescription className="mt-1">Customer: {order.customerName}</CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  {order.status !== "COMPLETED" && order.status !== "CANCELLED" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => optimizeRoute.mutate(order.id)}
                      >
                        <Route className="h-3.5 w-3.5" />
                        Optimize Pick Route
                      </Button>
                      {order.status === "PICKED" && (
                        <Button
                          size="sm"
                          onClick={() =>
                            updateOrder.mutate({ orderId: order.id, action: "complete" })
                          }
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete Order
                        </Button>
                      )}
                      {order.status !== "PICKED" && (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() =>
                            updateOrder.mutate({ orderId: order.id, action: "cancel" })
                          }
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel & Release
                        </Button>
                      )}
                    </>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {order.pickingTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">#{task.sequenceOrder}</Badge>
                        <span className="font-mono font-semibold">{task.location.code}</span>
                        <span>
                          {task.product.sku} — {task.product.name}
                        </span>
                        <span className="tabular-nums text-slate-500">
                          (Pick: {task.pickedQty}/{task.quantity})
                        </span>
                      </div>
                      {task.status === "COMPLETED" ? (
                        <Badge variant="success">Picked</Badge>
                      ) : order.status === "CANCELLED" ? (
                        <Badge variant="secondary">Cancelled</Badge>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            confirmTask.mutate({ taskId: task.id, pickedQty: task.quantity })
                          }
                        >
                          Confirm Pick ({task.quantity})
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
