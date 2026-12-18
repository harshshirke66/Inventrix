"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, PackageCheck, RefreshCw, ShoppingCart, Truck, XCircle } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader, EmptyState, Loading } from "@/components/ui/page-header";

interface ReplenishmentRequest {
  id: string;
  currentStock: number;
  reservedStock: number;
  minStockLevel: number;
  recommendedQty: number;
  product: { sku: string; name: string };
}

interface PurchaseOrderRecord {
  id: string;
  poNumber: string;
  status: string;
  totalAmount: string;
  createdAt: string;
  supplier: { name: string };
  items: Array<{ quantity: number; product: { sku: string; name: string } }>;
}

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function RestockPage() {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [bins, setBins] = useState<Record<string, string>>({});

  const requests = useQuery({
    queryKey: ["procurement-replenishment"],
    queryFn: () => apiFetch<{ requests: ReplenishmentRequest[] }>("/api/procurement/replenishment"),
  });
  const orders = useQuery({
    queryKey: ["procurement-pos"],
    queryFn: () =>
      apiFetch<{ purchaseOrders: PurchaseOrderRecord[] }>("/api/procurement/purchase-orders"),
  });

  const all = orders.data?.purchaseOrders ?? [];
  const waiting = all.filter((po) => ["APPROVED", "SENT", "PENDING_APPROVAL"].includes(po.status));
  const received = all.filter((po) => po.status === "RECEIVED");

  const locations = useQuery({
    queryKey: ["all-bins"],
    enabled: waiting.length > 0,
    queryFn: async () => {
      const { warehouses } = await apiFetch<{ warehouses: Array<{ id: string; code: string }> }>(
        "/api/warehouses"
      );
      const lists = await Promise.all(
        warehouses.map(async (w) => {
          const data = await apiFetch<{ locations: Array<{ id: string; code: string }> }>(
            `/api/warehouses/${w.id}/locations`
          );
          return data.locations.map((l) => ({ id: l.id, label: `${w.code} / ${l.code}` }));
        })
      );
      return lists.flat();
    },
  });

  const done = () => {
    setError(null);
    void queryClient.invalidateQueries();
  };
  const failed = (err: Error) =>
    setError(err instanceof ApiClientError ? err.message : "That did not work. Try again.");

  const scan = useMutation({
    mutationFn: () => apiFetch("/api/procurement/replenishment", { method: "POST" }),
    onSuccess: done,
    onError: failed,
  });
  const decide = useMutation({
    mutationFn: (p: { id: string; decision: "APPROVE" | "REJECT" }) =>
      apiFetch(`/api/procurement/purchase-orders/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision: p.decision }),
      }),
    onSuccess: done,
    onError: failed,
  });
  const receive = useMutation({
    mutationFn: (p: { id: string; locationId: string }) =>
      apiFetch(`/api/procurement/purchase-orders/${p.id}/receive`, {
        method: "POST",
        body: JSON.stringify({ locationId: p.locationId }),
      }),
    onSuccess: done,
    onError: failed,
  });

  const items = (po: PurchaseOrderRecord) =>
    po.items.map((i) => `${i.quantity} × ${i.product.name}`).join(", ");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Restock & Receive"
        description="See what is running low, and put arriving goods into a bin."
        actions={
          <Button onClick={() => scan.mutate()} disabled={scan.isPending}>
            <RefreshCw className={`h-4 w-4 ${scan.isPending ? "animate-spin" : ""}`} />
            Check low stock
          </Button>
        }
      />

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Arriving orders</CardTitle>
          <CardDescription>When the goods reach you, choose a bin and receive them.</CardDescription>
        </CardHeader>
        <CardContent>
          {orders.isLoading ? (
            <Loading />
          ) : !waiting.length ? (
            <EmptyState
              icon={Truck}
              title="Nothing is on the way"
              description="Orders you place with vendors wait here until the goods arrive."
            />
          ) : (
            <div className="space-y-3">
              {waiting.map((po) => (
                <div key={po.id} className="flex flex-wrap items-center gap-4 rounded-xl border p-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Truck className="h-5 w-5" />
                  </span>
                  <div className="min-w-48 flex-1">
                    <p className="text-base font-semibold text-slate-900">{po.supplier.name}</p>
                    <p className="text-sm text-slate-600">{items(po)}</p>
                    <p className="text-xs text-slate-400">
                      <span className="font-mono">{po.poNumber}</span> · ordered {date(po.createdAt)}
                    </p>
                  </div>
                  {po.status === "PENDING_APPROVAL" ? (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => decide.mutate({ id: po.id, decision: "APPROVE" })}>
                        <CheckCircle2 className="h-4 w-4" />
                        Approve
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => decide.mutate({ id: po.id, decision: "REJECT" })}>
                        <XCircle className="h-4 w-4" />
                        Reject
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Bin to receive ${po.poNumber} into`}
                        className="h-10 min-w-52 px-3 text-sm"
                        value={bins[po.id] ?? ""}
                        onChange={(e) => setBins((b) => ({ ...b, [po.id]: e.target.value }))}
                      >
                        <option value="">{locations.isLoading ? "Loading bins..." : "Choose a bin"}</option>
                        {locations.data?.map((bin) => (
                          <option key={bin.id} value={bin.id}>
                            {bin.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        disabled={!bins[po.id] || receive.isPending}
                        onClick={() => receive.mutate({ id: po.id, locationId: bins[po.id]! })}
                      >
                        <PackageCheck className="h-4 w-4" />
                        Receive goods
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Running low</CardTitle>
          <CardDescription>Products at or below their minimum stock.</CardDescription>
        </CardHeader>
        <CardContent>
          {requests.isLoading ? (
            <Loading />
          ) : !requests.data?.requests.length ? (
            <EmptyState
              icon={AlertTriangle}
              title="Nothing is running low"
              description="Press Check low stock to look again."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {requests.data.requests.map((r) => (
                <div key={r.id} className="space-y-3 rounded-xl border p-4">
                  <div>
                    <p className="text-base font-semibold text-slate-900">{r.product.name}</p>
                    <p className="font-mono text-xs text-slate-400">{r.product.sku}</p>
                  </div>
                  <div className="flex gap-2">
                    <Badge variant="destructive">{r.currentStock - r.reservedStock} left</Badge>
                    <Badge variant="outline">minimum {r.minStockLevel}</Badge>
                  </div>
                  <Link
                    href="/suppliers"
                    className="flex h-10 items-center justify-center gap-2 rounded-lg bg-navy text-sm font-semibold text-white hover:opacity-90"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    Order {r.recommendedQty} from a vendor
                  </Link>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {received.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Received</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {received.map((po) => (
              <div key={po.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {po.supplier.name} · {items(po)}
                  </p>
                  <p className="font-mono text-xs text-slate-400">{po.poNumber}</p>
                </div>
                <Badge variant="success">Received</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
