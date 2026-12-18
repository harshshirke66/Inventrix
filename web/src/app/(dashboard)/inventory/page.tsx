"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, History, Boxes } from "lucide-react";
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
}

interface WarehouseOption {
  id: string;
  code: string;
  name: string;
}

interface LocationOption {
  id: string;
  code: string;
  warehouseId: string;
}

interface InventoryRow {
  id: string;
  quantity: number;
  reservedQuantity: number;
  product: { id: string; sku: string; name: string; unitOfMeasure: string; minStockLevel: number };
  location: { id: string; code: string; warehouse: { code: string; name: string } };
}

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

const OP_TABS = [
  { id: "INWARD", label: "Inward (+)" },
  { id: "OUTWARD", label: "Outward (-)" },
  { id: "ADJUSTMENT", label: "Adjustment (=)" },
  { id: "TRANSFER", label: "Transfer (⇄)" },
] as const;

export default function InventoryPage() {
  const queryClient = useQueryClient();
  const [opType, setOpType] = useState<"INWARD" | "OUTWARD" | "ADJUSTMENT" | "TRANSFER">("INWARD");
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [fromLocationId, setFromLocationId] = useState("");
  const [toLocationId, setToLocationId] = useState("");
  const [quantity, setQuantity] = useState("10");
  const [reason, setReason] = useState("");
  const [minStock, setMinStock] = useState("");
  const [reorderQty, setReorderQty] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: productsData } = useQuery({
    queryKey: ["products-options"],
    queryFn: () => apiFetch<{ products: ProductOption[] }>("/api/products?pageSize=100"),
  });

  const { data: warehousesData } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => apiFetch<{ warehouses: WarehouseOption[] }>("/api/warehouses"),
  });

  const { data: locationsData } = useQuery({
    queryKey: ["warehouse-locations", warehouseId],
    enabled: Boolean(warehouseId),
    queryFn: () =>
      apiFetch<{ locations: LocationOption[] }>(`/api/warehouses/${warehouseId}/locations`),
  });

  const { data: inventoryData } = useQuery({
    queryKey: ["inventory"],
    queryFn: () => apiFetch<{ inventory: InventoryRow[] }>("/api/inventory"),
  });

  const { data: txData } = useQuery({
    queryKey: ["inventory-transactions"],
    queryFn: () => apiFetch<{ transactions: TransactionRow[] }>("/api/inventory/transactions"),
  });

  const submitOperation = useMutation({
    mutationFn: () =>
      apiFetch("/api/inventory/transactions", {
        method: "POST",
        body: JSON.stringify({
          productId,
          type: opType,
          quantity: Number(quantity),
          ...(opType === "TRANSFER"
            ? { fromLocationId, toLocationId }
            : { locationId }),
          reason: reason || undefined,
          ...(opType === "INWARD"
            ? {
                minStockLevel: minStock ? Number(minStock) : undefined,
                reorderQuantity: reorderQty ? Number(reorderQty) : undefined,
              }
            : {}),
        }),
      }),
    onSuccess: () => {
      setError(null);
      setReason("");
      setMinStock("");
      setReorderQty("");
      void queryClient.invalidateQueries({ queryKey: ["inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-metrics"] });
    },
    onError: (err) => {
      setError(err instanceof ApiClientError ? err.message : "Operation failed");
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Operations & Ledger"
        description="Execute concurrency-safe stock inward, outward, adjustments, and bin transfers."
      />

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4 text-primary" />
              Record Stock Movement
            </CardTitle>
            <CardDescription>
              Every movement is wrapped in a database transaction and recorded in the audit ledger.
            </CardDescription>
          </div>
          <div className="inline-flex rounded-md border bg-slate-100 p-0.5">
            {OP_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOpType(tab.id)}
                className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                  opType === tab.id
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              submitOperation.mutate();
            }}
          >
            <select
              className="h-9 rounded-md border border-input bg-card px-3 text-sm"
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              required
            >
              <option value="">Select Product...</option>
              {productsData?.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>

            <select
              className="h-9 rounded-md border border-input bg-card px-3 text-sm"
              value={warehouseId}
              onChange={(e) => {
                setWarehouseId(e.target.value);
                setLocationId("");
                setFromLocationId("");
                setToLocationId("");
              }}
              required
            >
              <option value="">Select Warehouse...</option>
              {warehousesData?.warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>

            {opType === "TRANSFER" ? (
              <>
                <select
                  className="h-9 rounded-md border border-input bg-card px-3 text-sm"
                  value={fromLocationId}
                  onChange={(e) => setFromLocationId(e.target.value)}
                  required
                >
                  <option value="">From Bin Location...</option>
                  {locationsData?.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code}
                    </option>
                  ))}
                </select>
                <select
                  className="h-9 rounded-md border border-input bg-card px-3 text-sm"
                  value={toLocationId}
                  onChange={(e) => setToLocationId(e.target.value)}
                  required
                >
                  <option value="">To Bin Location...</option>
                  {locationsData?.locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.code}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <select
                className="h-9 rounded-md border border-input bg-card px-3 text-sm"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                required
              >
                <option value="">Select Bin Location...</option>
                {locationsData?.locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code}
                  </option>
                ))}
              </select>
            )}

            <Input
              type="number"
              min={opType === "ADJUSTMENT" ? 0 : 1}
              placeholder={opType === "ADJUSTMENT" ? "New exact quantity" : "Quantity"}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />

            <Input
              placeholder="Reason / reference note (optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={opType === "TRANSFER" ? "" : "sm:col-span-2"}
            />

            {opType === "INWARD" && (
              <>
                <Input
                  type="number"
                  min={0}
                  placeholder="Min stock alert (optional)"
                  aria-label="Minimum stock before an alert"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                />
                <Input
                  type="number"
                  min={1}
                  placeholder="Reorder quantity (optional)"
                  aria-label="Quantity to reorder"
                  value={reorderQty}
                  onChange={(e) => setReorderQty(e.target.value)}
                />
              </>
            )}

            <div className="sm:col-span-3">
              <Button type="submit" disabled={submitOperation.isPending}>
                {submitOperation.isPending ? "Recording..." : "Execute Stock Operation"}
              </Button>
            </div>
          </form>
          {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Current Stock by Location</CardTitle>
          </CardHeader>
          <CardContent>
            {!inventoryData?.inventory.length ? (
              <EmptyState
                icon={Boxes}
                title="No stock on hand"
                description="Record an inward stock movement above to populate bin balances."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b text-xs text-slate-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Product</th>
                      <th className="py-2 pr-3 font-medium">Warehouse / Bin</th>
                      <th className="py-2 pr-3 font-medium">On Hand</th>
                      <th className="py-2 font-medium">Reserved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {inventoryData.inventory.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/60">
                        <td className="py-2 pr-3 font-medium text-slate-900">
                          <span className="font-mono text-xs text-slate-500">{row.product.sku}</span>{" "}
                          {row.product.name}
                        </td>
                        <td className="py-2 pr-3 text-xs text-slate-600">
                          {row.location.warehouse.code} / {row.location.code}
                        </td>
                        <td className="py-2 pr-3 font-semibold tabular-nums">{row.quantity}</td>
                        <td className="py-2 tabular-nums text-slate-500">{row.reservedQuantity}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              Transaction Ledger
            </CardTitle>
          </CardHeader>
          <CardContent>
            {!txData?.transactions.length ? (
              <EmptyState
                icon={History}
                title="No transactions yet"
                description="Every stock mutation will be logged here with before/after quantities."
              />
            ) : (
              <div className="space-y-2.5">
                {txData.transactions.slice(0, 15).map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-md border p-2.5 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge
                          variant={
                            tx.type === "INWARD"
                              ? "success"
                              : tx.type === "OUTWARD"
                                ? "destructive"
                                : "outline"
                          }
                        >
                          {tx.type}
                        </Badge>
                        <span className="font-medium text-slate-900">
                          {tx.product.sku} ({tx.quantity})
                        </span>
                      </div>
                      <div className="mt-1 text-slate-500">
                        {tx.warehouse.code}
                        {tx.fromLocation ? ` • From ${tx.fromLocation.code}` : ""}
                        {tx.toLocation ? ` • To ${tx.toLocation.code}` : ""}
                        {tx.reason ? ` • ${tx.reason}` : ""}
                      </div>
                    </div>
                    <div className="text-right tabular-nums text-slate-500">
                      <div>
                        {tx.previousQty} → {tx.newQty}
                      </div>
                      <div>{tx.performedBy?.name ?? "System"}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
