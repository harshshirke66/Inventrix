"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Phone, Plus, Send, ShoppingCart, Trash2, Truck, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { daysLate, dispatchProgress } from "@/lib/order-progress";
import { describeQuantity } from "@/lib/packing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Loading, PageHeader } from "@/components/ui/page-header";
import { VendorOrderForm } from "@/components/vendor-order-form";
import { VendorPrices } from "@/components/vendor-prices";

export interface Vendor {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  /** Set once they have been invited. */
  userId: string | null;
  supplierProducts: Array<{
    id: string;
    unitPrice: string;
    moq: number;
    product: { id: string; sku: string; name: string };
  }>;
}

export interface ProductOption {
  id: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
}

interface Order {
  id: string;
  poNumber: string;
  status: string;
  createdAt: string;
  expectedAt: string | null;
  deadlineAt: string | null;
  vendorNote: string | null;
  followups: Array<{
    id: string;
    status: string;
    automatic: boolean;
    summary: string | null;
    transcript: Array<{ who: "agent" | "vendor"; text: string }> | null;
    createdAt: string;
  }>;
  vendorUpdatedAt: string | null;
  supplier: { name: string };
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    boxSize: number | null;
    packType: string | null;
    packInner: number | null;
    product: { name: string; unitOfMeasure: string };
  }>;
}

const emptyVendor = { name: "", contactName: "", email: "", phone: "" };

export default function VendorsPage() {
  const [tab, setTab] = useState<"vendors" | "orders">("vendors");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyVendor);
  const [ordering, setOrdering] = useState("");
  const [message, setMessage] = useState("");

  const vendors = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => apiFetch<{ suppliers: Vendor[] }>("/api/suppliers"),
  });
  const products = useQuery({
    queryKey: ["products", "for-orders"],
    queryFn: () => apiFetch<{ products: ProductOption[] }>("/api/products?pageSize=100"),
  });
  const orders = useQuery({
    queryKey: ["vendor-orders"],
    queryFn: () => apiFetch<{ orders: Order[] }>("/api/vendor-orders"),
    // Vendors update these while the page is open.
    refetchInterval: 30_000,
    // Not every role that sees vendors may see what was ordered.
    retry: false,
  });

  const add = useMutation({
    mutationFn: () => apiFetch("/api/suppliers", { method: "POST", body: JSON.stringify(form) }),
    onSuccess: () => {
      setMessage(`${form.name} added. Now send them an invite.`);
      setForm(emptyVendor);
      setAdding(false);
    },
  });
  const invite = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ email: string; temporaryPassword: string; emailed: boolean }>(
        `/api/suppliers/${id}/invite`,
        { method: "POST" }
      ),
    onSuccess: (r) =>
      setMessage(
        r.emailed
          ? `Invite emailed to ${r.email}.`
          : `Email not sent. Give ${r.email} this temporary password: ${r.temporaryPassword}`
      ),
  });

  const remove = useMutation({
    mutationFn: (v: Vendor) => apiFetch(`/api/suppliers/${v.id}`, { method: "DELETE" }),
    onSuccess: (_, v) => setMessage(`${v.name} deleted.`),
  });

  const list = vendors.data?.suppliers ?? [];
  const openOrders = orders.data?.orders.filter((o) => o.status !== "RECEIVED").length ?? 0;
  const field = (key: keyof typeof emptyVendor, label: string, type = "text") => (
    <label className="text-xs text-slate-600">
      {label}
      <Input
        type={type}
        required={key === "name" || key === "email"}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      />
    </label>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Vendors"
        description="1. Add a vendor  →  2. Send invite  →  3. Order. The vendor updates the dispatch and you see it under Orders."
        actions={
          <Button size="sm" onClick={() => setAdding((v) => !v)}>
            {adding ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {adding ? "Close" : "Add vendor"}
          </Button>
        }
      />

      {message && (
        <p className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {message}
        </p>
      )}

      {adding && (
        <Card>
          <CardContent className="pt-4">
            <form
              className="grid gap-3 sm:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                add.mutate();
              }}
            >
              {field("name", "Company name")}
              {field("contactName", "Contact person")}
              {field("email", "Email (the vendor signs in with it)", "email")}
              {field("phone", "Phone")}
              <Button type="submit" disabled={add.isPending} className="sm:col-span-2">
                {add.isPending ? "Saving..." : "Save vendor"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-2">
        {(["vendors", "orders"] as const).map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? "primary" : "outline"}
            aria-pressed={tab === t}
            onClick={() => setTab(t)}
          >
            {t === "vendors" ? `Vendors (${list.length})` : `Orders (${openOrders} open)`}
          </Button>
        ))}
      </div>

      {tab === "vendors" &&
        (vendors.isLoading ? (
          <Loading />
        ) : !list.length ? (
          <EmptyState
            icon={Truck}
            title="No vendors yet"
            description="Press Add vendor to add your first one."
          />
        ) : (
          list.map((v) => (
            <Card key={v.id}>
              <CardContent className="space-y-3 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-2 font-semibold text-slate-900">
                      {v.name}
                      <Badge variant={v.userId ? "success" : "warning"}>
                        {v.userId ? "Invited" : "Not invited"}
                      </Badge>
                    </p>
                    <p className="text-xs text-slate-500">
                      {[v.contactName, v.email, v.phone].filter(Boolean).join(" · ") ||
                        "No contact details"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!v.email || invite.isPending}
                      onClick={() => invite.mutate(v.id)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {v.userId ? "Resend password" : "Send invite"}
                    </Button>
                    <Button size="sm" onClick={() => setOrdering(ordering === v.id ? "" : v.id)}>
                      <ShoppingCart className="h-3.5 w-3.5" />
                      {ordering === v.id ? "Cancel order" : "New order"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Delete ${v.name}`}
                      disabled={remove.isPending}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Delete ${v.name}? Their sign-in stops working. Past orders stay in the Orders tab.`
                          )
                        ) {
                          remove.mutate(v);
                        }
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                      Delete
                    </Button>
                  </div>
                </div>
                {!v.email && (
                  <p className="text-xs text-amber-700">No email, so they cannot be invited.</p>
                )}
                {ordering === v.id && (
                  <VendorOrderForm
                    vendor={v}
                    products={products.data?.products ?? []}
                    onPlaced={(text) => {
                      setMessage(text);
                      setOrdering("");
                      setTab("orders");
                    }}
                  />
                )}
                <VendorPrices vendor={v} products={products.data?.products ?? []} />
              </CardContent>
            </Card>
          ))
        ))}

      {tab === "orders" &&
        (orders.isLoading ? (
          <Loading />
        ) : orders.error ? (
          <p className="text-sm text-red-700">{orders.error.message}</p>
        ) : !orders.data?.orders.length ? (
          <EmptyState
            icon={ShoppingCart}
            title="No orders yet"
            description="Open the Vendors tab and press New order."
          />
        ) : (
          <>
            {orders.data.orders.map((o) => (
              <OrderRow key={o.id} order={o} />
            ))}
            <p className="text-xs text-slate-500">
              When goods arrive, receive them into a bin on the AI Procurement page.
            </p>
          </>
        ))}
    </div>
  );
}

function OrderRow({ order }: { order: Order }) {
  const progress = dispatchProgress(order.items);
  const received = order.status === "RECEIVED";
  const late = daysLate(order);
  const call = useMutation({
    mutationFn: () => apiFetch(`/api/vendor-orders/${order.id}/call`, { method: "POST" }),
  });
  return (
    <Card>
      <CardContent className="space-y-2 pt-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>
            <b className="text-slate-900">{order.supplier.name}</b>{" "}
            <span className="font-mono text-xs text-slate-500">{order.poNumber}</span>
          </p>
          <Badge
            variant={
              late
                ? "destructive"
                : received || progress.dispatched === progress.ordered
                  ? "success"
                  : "warning"
            }
          >
            {received ? "Received" : late ? `${late} day(s) late` : progress.label}
          </Badge>
        </div>
        {order.items.map((i) => (
          <p key={i.id} className="text-xs text-slate-600">
            {i.product.name}: <b>{i.dispatchedQty}</b> of{" "}
            {describeQuantity({ ...i, unit: i.product.unitOfMeasure })} dispatched
          </p>
        ))}
        <p className="text-xs text-slate-500">
          {order.deadlineAt && `Needed by ${new Date(order.deadlineAt).toLocaleDateString()} · `}
          {order.expectedAt
            ? `Expected ${new Date(order.expectedAt).toLocaleDateString()}`
            : "No arrival date yet"}
          {order.vendorNote && ` · ${order.vendorNote}`}
          {order.vendorUpdatedAt &&
            ` · updated ${new Date(order.vendorUpdatedAt).toLocaleString()}`}
        </p>
        {!received && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={late ? "primary" : "outline"}
              disabled={call.isPending || order.followups[0]?.status === "RINGING"}
              onClick={() => call.mutate()}
            >
              <Phone className="h-3.5 w-3.5" />
              {order.followups[0]?.status === "RINGING" ? "Ringing the vendor..." : "Follow-up call"}
            </Button>
            <span className="text-xs text-slate-500">Rings in the vendor&apos;s phone app.</span>
          </div>
        )}
        {order.followups.map((f) => (
          <div key={f.id} className="space-y-1 border-t pt-2 text-xs">
            <p className="font-medium text-slate-700">
              {f.automatic ? "Automatic call" : "Call"} · {new Date(f.createdAt).toLocaleString()} ·{" "}
              {f.status.replace("_", " ").toLowerCase()}
            </p>
            {f.summary && <p className="text-slate-700">{f.summary}</p>}
            {Boolean(f.transcript?.length) && (
              <details>
                <summary className="cursor-pointer text-slate-500">Read conversation</summary>
                {f.transcript?.map((t, index) => (
                  <p key={index} className="pt-1 text-slate-600">
                    <b>{t.who === "agent" ? "AI" : "Vendor"}:</b> {t.text}
                  </p>
                ))}
              </details>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
