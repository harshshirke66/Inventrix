"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Send, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { dispatchProgress } from "@/lib/order-progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Loading, PageHeader } from "@/components/ui/page-header";

interface Supplier {
  id: string;
  name: string;
  email: string | null;
  userId: string | null;
}

interface Order {
  id: string;
  poNumber: string;
  status: string;
  createdAt: string;
  expectedAt: string | null;
  vendorNote: string | null;
  vendorUpdatedAt: string | null;
  supplier: { name: string };
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    product: { name: string; unitOfMeasure: string };
  }>;
}

const selectClass = "h-9 w-full rounded-md border bg-white px-2 text-sm";
const emptyLine = { productId: "", quantity: "", unitPrice: "" };

export default function VendorOrdersPage() {
  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState([emptyLine]);
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState("");

  const suppliers = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => apiFetch<{ suppliers: Supplier[] }>("/api/suppliers"),
  });
  const products = useQuery({
    queryKey: ["products", "for-orders"],
    queryFn: () =>
      apiFetch<{ products: Array<{ id: string; sku: string; name: string }> }>(
        "/api/products?pageSize=100"
      ),
  });
  const orders = useQuery({
    queryKey: ["vendor-orders"],
    queryFn: () => apiFetch<{ orders: Order[] }>("/api/vendor-orders"),
    // Vendors update these while the page is open.
    refetchInterval: 30_000,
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

  const filled = lines.filter((l) => l.productId && Number(l.quantity) > 0);
  const place = useMutation({
    mutationFn: () =>
      apiFetch<{ order: { poNumber: string }; emailed: boolean; invited: boolean }>(
        "/api/vendor-orders",
        {
          method: "POST",
          body: JSON.stringify({
            supplierId,
            notes,
            items: filled.map((l) => ({
              productId: l.productId,
              quantity: Number(l.quantity),
              unitPrice: Number(l.unitPrice || 0),
            })),
          }),
        }
      ),
    onSuccess: (r) => {
      setLines([emptyLine]);
      setNotes("");
      setMessage(
        `${r.order.poNumber} placed.` +
          (r.emailed ? " The vendor was emailed." : " No email was sent.") +
          (r.invited ? "" : " Invite the vendor so they can sign in and update it.")
      );
    },
  });

  const chosen = suppliers.data?.suppliers.find((s) => s.id === supplierId);
  const change = (index: number, patch: Partial<typeof emptyLine>) =>
    setLines((all) => all.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vendor Orders"
        description="Invite vendors, order from them and watch what they dispatch."
      />
      {message && (
        <p className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {message}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>New order</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Vendor"
              className={`${selectClass} flex-1`}
              value={supplierId}
              onChange={(e) => setSupplierId(e.target.value)}
            >
              <option value="">Select vendor</option>
              {suppliers.data?.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} {s.userId ? "" : "(not invited)"}
                </option>
              ))}
            </select>
            <Button
              variant="outline"
              disabled={!chosen?.email || invite.isPending}
              onClick={() => invite.mutate(supplierId)}
            >
              <Send className="h-3.5 w-3.5" />
              {chosen?.userId ? "Send new password" : "Send invite"}
            </Button>
          </div>
          {suppliers.data?.suppliers.length === 0 && (
            <p className="text-xs text-slate-500">Add a vendor on the Suppliers page first.</p>
          )}
          {chosen && !chosen.email && (
            <p className="text-xs text-amber-700">This vendor has no email address.</p>
          )}

          {lines.map((line, index) => (
            <div key={index} className="flex flex-wrap gap-2">
              <select
                aria-label="Product"
                className={`${selectClass} flex-1`}
                value={line.productId}
                onChange={(e) => change(index, { productId: e.target.value })}
              >
                <option value="">Select product</option>
                {products.data?.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
              <Input
                type="number"
                min={1}
                placeholder="Quantity"
                className="w-28"
                value={line.quantity}
                onChange={(e) => change(index, { quantity: e.target.value })}
              />
              <Input
                type="number"
                min={0}
                placeholder="Unit price ₹"
                className="w-32"
                value={line.unitPrice}
                onChange={(e) => change(index, { unitPrice: e.target.value })}
              />
              <Button
                variant="outline"
                aria-label="Remove line"
                disabled={lines.length === 1}
                onClick={() => setLines((all) => all.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setLines((all) => [...all, emptyLine])}>
            <Plus className="h-3.5 w-3.5" />
            Add product
          </Button>
          <Input
            placeholder="Note to the vendor (optional)"
            value={notes}
            maxLength={500}
            onChange={(e) => setNotes(e.target.value)}
          />
          <Button
            disabled={!supplierId || !filled.length || place.isPending}
            onClick={() => place.mutate()}
          >
            {place.isPending ? "Placing..." : "Place order"}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Orders</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {orders.isLoading ? (
            <Loading />
          ) : !orders.data?.orders.length ? (
            <EmptyState icon={Send} title="No orders yet" description="Place one above." />
          ) : (
            orders.data.orders.map((o) => {
              const progress = dispatchProgress(o.items);
              return (
                <div key={o.id} className="space-y-1 rounded-md border p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p>
                      <b className="font-mono text-slate-900">{o.poNumber}</b> · {o.supplier.name}
                    </p>
                    <Badge
                      variant={
                        o.status === "RECEIVED" || progress.dispatched === progress.ordered
                          ? "success"
                          : "warning"
                      }
                    >
                      {o.status === "RECEIVED" ? "Received" : progress.label}
                    </Badge>
                  </div>
                  {o.items.map((i) => (
                    <p key={i.id} className="text-slate-600">
                      {i.product.name}: {i.dispatchedQty} of {i.quantity} {i.product.unitOfMeasure}{" "}
                      dispatched
                    </p>
                  ))}
                  <p className="text-slate-500">
                    {o.expectedAt
                      ? `Expected ${new Date(o.expectedAt).toLocaleDateString()}`
                      : "No arrival date yet"}
                    {o.vendorNote && ` · ${o.vendorNote}`}
                    {o.vendorUpdatedAt &&
                      ` · updated ${new Date(o.vendorUpdatedAt).toLocaleString()}`}
                  </p>
                </div>
              );
            })
          )}
          <p className="text-xs text-slate-500">
            When goods arrive, receive them into a bin on the AI Procurement page.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
