"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { LogOut, Package } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { dispatchProgress } from "@/lib/order-progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Loading } from "@/components/ui/page-header";
import { Logo } from "@/components/logo";

interface Order {
  id: string;
  poNumber: string;
  status: string;
  notes: string | null;
  createdAt: string;
  expectedAt: string | null;
  vendorNote: string | null;
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    product: { sku: string; name: string; unitOfMeasure: string };
  }>;
}

export function VendorOrders({ name }: { name: string }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => apiFetch<{ orders: Order[] }>("/api/vendor/orders"),
    refetchInterval: 30_000,
  });

  async function signOut() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <Logo className="h-10" />
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-600">{name}</span>
          <Button size="sm" variant="outline" onClick={() => void signOut()}>
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </Button>
        </div>
      </header>
      <h1 className="text-xl font-semibold text-slate-900">Your orders</h1>

      {isLoading && <Loading />}
      {error && <p className="text-sm text-red-700">{error.message}</p>}
      {data?.orders.length === 0 && (
        <EmptyState
          icon={Package}
          title="No orders yet"
          description="Orders placed with you will appear here."
        />
      )}
      {data?.orders.map((order) => (
        // Keyed by what is saved, so the boxes refill after an update.
        <OrderCard
          key={`${order.id}:${order.items.map((i) => i.dispatchedQty).join()}`}
          order={order}
        />
      ))}
    </main>
  );
}

function OrderCard({ order }: { order: Order }) {
  const open = order.status !== "RECEIVED";
  const [sent, setSent] = useState<Record<string, string>>(
    Object.fromEntries(order.items.map((i) => [i.id, String(i.dispatchedQty)]))
  );
  const [date, setDate] = useState(order.expectedAt?.slice(0, 10) ?? "");
  const [note, setNote] = useState(order.vendorNote ?? "");
  const progress = dispatchProgress(order.items);

  const save = useMutation({
    mutationFn: () =>
      apiFetch(`/api/vendor/orders/${order.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          items: order.items.map((i) => ({ id: i.id, dispatched: Number(sent[i.id] || 0) })),
          expectedDate: date,
          note,
        }),
      }),
  });

  return (
    <Card>
      <CardContent className="space-y-3 pt-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            <b className="font-mono text-slate-900">{order.poNumber}</b>{" "}
            <span className="text-slate-500">
              {new Date(order.createdAt).toLocaleDateString()}
            </span>
          </p>
          <Badge variant={open ? "warning" : "success"}>{open ? progress.label : "Received"}</Badge>
        </div>
        {order.notes && <p className="text-slate-600">Note from buyer: {order.notes}</p>}

        {order.items.map((i) => (
          <label key={i.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <b>{i.product.name}</b>
              <span className="block text-xs text-slate-500">
                Ordered {i.quantity} {i.product.unitOfMeasure}
              </span>
            </span>
            <span className="flex items-center gap-2 text-xs text-slate-600">
              Dispatched
              <Input
                type="number"
                min={0}
                max={i.quantity}
                className="w-24"
                disabled={!open}
                value={sent[i.id] ?? ""}
                onChange={(e) => setSent((s) => ({ ...s, [i.id]: e.target.value }))}
              />
            </span>
          </label>
        ))}

        {open && (
          <>
            <label className="block text-xs text-slate-600">
              Expected arrival
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
            <label className="block text-xs text-slate-600">
              Note (vehicle, tracking, delay)
              <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
            </label>
            <Button disabled={save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "Saving..." : "Save update"}
            </Button>
          </>
        )}
        {save.isSuccess && <p className="text-xs text-green-700">Sent to the buyer.</p>}
      </CardContent>
    </Card>
  );
}
