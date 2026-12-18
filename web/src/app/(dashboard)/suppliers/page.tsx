"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Mail,
  Phone,
  Plus,
  Send,
  ShoppingCart,
  Trash2,
  Truck,
  User,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { daysLate } from "@/lib/order-progress";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Loading, PageHeader } from "@/components/ui/page-header";
import { Initials, VendorOrderCard, type Order } from "@/components/vendor-order-card";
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

const emptyVendor = { name: "", contactName: "", email: "", phone: "" };

type Filter = "all" | "open" | "late" | "received";

const matches: Record<Filter, (order: Order) => boolean> = {
  all: () => true,
  open: (o) => o.status !== "RECEIVED",
  late: (o) => daysLate(o) > 0,
  received: (o) => o.status === "RECEIVED",
};

export default function VendorsPage() {
  const [tab, setTab] = useState<"vendors" | "orders">("vendors");
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyVendor);
  const [ordering, setOrdering] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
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
  const all = orders.data?.orders ?? [];
  const count = (key: Filter) => all.filter(matches[key]).length;
  const shown = all.filter(matches[filter]);
  const openFor = (name: string) => all.filter((o) => o.supplier.name === name && matches.open(o)).length;
  const show = (next: Filter) => {
    setFilter(next);
    setTab("orders");
  };
  const stats = [
    { label: "Vendors", value: list.length, icon: Truck, tone: "bg-slate-100 text-slate-700", open: () => setTab("vendors") },
    { label: "Open orders", value: count("open"), icon: ShoppingCart, tone: "bg-amber-50 text-amber-600", open: () => show("open") },
    { label: "Late", value: count("late"), icon: AlertTriangle, tone: "bg-red-50 text-red-600", open: () => show("late") },
    { label: "Received", value: count("received"), icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-600", open: () => show("received") },
  ];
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
    <div className="space-y-5">
      <PageHeader
        title="Vendors"
        description="Order from your vendors, watch the dispatch and follow up."
        actions={
          <Button onClick={() => setAdding((v) => !v)}>
            {adding ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {adding ? "Close" : "Add vendor"}
          </Button>
        }
      />

      {message && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {message}
          </span>
          <button aria-label="Dismiss" onClick={() => setMessage("")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {adding && (
        <Card>
          <CardContent className="p-5">
            <p className="mb-3 text-sm font-semibold text-slate-900">New vendor</p>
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((stat) => (
          <button key={stat.label} onClick={stat.open} className="text-left">
            <Card className="flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
              <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl", stat.tone)}>
                <stat.icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-2xl font-bold leading-none text-slate-900">{stat.value}</span>
                <span className="text-xs text-slate-500">{stat.label}</span>
              </span>
            </Card>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-1">
          {(["vendors", "orders"] as const).map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                "rounded-md px-5 py-1.5 text-sm font-medium transition",
                tab === t ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
              )}
            >
              {t === "vendors" ? "Vendors" : "Orders"}
            </button>
          ))}
        </div>
        {tab === "orders" && (
          <div className="flex flex-wrap gap-2">
            {(Object.keys(matches) as Filter[]).map((key) => (
              <button
                key={key}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium capitalize",
                  filter === key ? "border-navy bg-navy text-white" : "bg-white text-slate-600 hover:bg-slate-50"
                )}
              >
                {key} · {count(key)}
              </button>
            ))}
          </div>
        )}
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
          <div className="grid items-start gap-4 xl:grid-cols-2">
            {list.map((v) => (
              // The order form needs the full width.
              <Card key={v.id} className={cn(ordering === v.id && "xl:col-span-2")}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Initials name={v.name} />
                      <div>
                        <p className="text-base font-semibold text-slate-900">{v.name}</p>
                        <p className="text-xs text-slate-500">{openFor(v.name)} open order(s)</p>
                      </div>
                    </div>
                    <Badge variant={v.userId ? "success" : "warning"}>
                      {v.userId ? "Invited" : "Not invited"}
                    </Badge>
                  </div>
                  <ul className="space-y-1.5 text-sm text-slate-600">
                    {[
                      { icon: User, value: v.contactName },
                      { icon: Mail, value: v.email },
                      { icon: Phone, value: v.phone },
                    ].map(
                      (row, index) =>
                        row.value && (
                          <li key={index} className="flex items-center gap-2">
                            <row.icon className="h-3.5 w-3.5 text-slate-400" />
                            {row.value}
                          </li>
                        )
                    )}
                  </ul>
                  {!v.email && (
                    <p className="text-xs text-amber-700">No email, so they cannot be invited.</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                    <Button size="sm" onClick={() => setOrdering(ordering === v.id ? "" : v.id)}>
                      <ShoppingCart className="h-3.5 w-3.5" />
                      {ordering === v.id ? "Cancel order" : "New order"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!v.email || invite.isPending}
                      onClick={() => invite.mutate(v.id)}
                    >
                      <Send className="h-3.5 w-3.5" />
                      {v.userId ? "Resend password" : "Send invite"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto text-red-600"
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
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                  {ordering === v.id && (
                    <VendorOrderForm
                      vendor={v}
                      products={products.data?.products ?? []}
                      onPlaced={(text) => {
                        setMessage(text);
                        setOrdering("");
                        setFilter("all");
                        setTab("orders");
                      }}
                    />
                  )}
                  <VendorPrices vendor={v} products={products.data?.products ?? []} />
                </CardContent>
              </Card>
            ))}
          </div>
        ))}

      {tab === "orders" &&
        (orders.isLoading ? (
          <Loading />
        ) : orders.error ? (
          <p className="text-sm text-red-700">{orders.error.message}</p>
        ) : !shown.length ? (
          <EmptyState
            icon={ShoppingCart}
            title={all.length ? "No orders in this filter" : "No orders yet"}
            description={all.length ? "Pick another filter above." : "Open Vendors and press New order."}
          />
        ) : (
          <>
            <div className="grid items-start gap-4 2xl:grid-cols-2">
              {shown.map((o) => (
                <VendorOrderCard key={o.id} order={o} />
              ))}
            </div>
            <p className="text-xs text-slate-500">
              When goods arrive, receive them into a bin on the Restock & Receive page.
            </p>
          </>
        ))}
    </div>
  );
}
