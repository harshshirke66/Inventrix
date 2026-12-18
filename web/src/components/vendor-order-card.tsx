"use client";

import { useMutation } from "@tanstack/react-query";
import { CalendarClock, Check, ChevronDown, FileText, Phone, PhoneCall, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { daysLate, dispatchProgress } from "@/lib/order-progress";
import { describeAmount, describeQuantity } from "@/lib/packing";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export interface Order {
  id: string;
  poNumber: string;
  status: string;
  createdAt: string;
  expectedAt: string | null;
  deadlineAt: string | null;
  vendorNote: string | null;
  vendorUpdatedAt: string | null;
  supplier: { name: string };
  documents: Array<{ kind: string; title: string; path: string }>;
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    boxSize: number | null;
    packType: string | null;
    packInner: number | null;
    product: { name: string; unitOfMeasure: string };
  }>;
  followups: Array<{
    id: string;
    status: string;
    automatic: boolean;
    summary: string | null;
    transcript: Array<{ who: "agent" | "vendor"; text: string }> | null;
    createdAt: string;
  }>;
}

const date = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export function Initials({ name }: { name: string }) {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white">
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase())
        .join("")}
    </span>
  );
}

const CALL_STATUS: Record<string, [string, "warning" | "success" | "destructive"]> = {
  RINGING: ["Ringing", "warning"],
  IN_PROGRESS: ["Talking now", "warning"],
  DONE: ["Completed", "success"],
  MISSED: ["Missed", "destructive"],
};

/** One order with a vendor: how far it has got, when it is due, and the calls about it. */
export function VendorOrderCard({ order }: { order: Order }) {
  const progress = dispatchProgress(order.items);
  const received = order.status === "RECEIVED";
  const late = daysLate(order);
  const ringing = order.followups[0]?.status === "RINGING";
  const call = useMutation({
    mutationFn: () => apiFetch(`/api/vendor-orders/${order.id}/call`, { method: "POST" }),
  });

  const steps = [
    { label: "Ordered", done: true },
    { label: "Dispatched", done: received || progress.dispatched === progress.ordered },
    { label: "Arrival date given", done: received || Boolean(order.expectedAt) },
    { label: "Received", done: received },
  ];
  const facts = [
    { label: "Needed by", value: order.deadlineAt ? date(order.deadlineAt) : "Not set" },
    { label: "Vendor says", value: order.expectedAt ? date(order.expectedAt) : "No date yet" },
    {
      label: "Last update",
      value: order.vendorUpdatedAt ? dateTime(order.vendorUpdatedAt) : "None yet",
    },
  ];

  return (
    <Card className={cn("overflow-hidden", late > 0 && "border-red-300")}>
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 border-b p-5",
          late > 0 && "bg-red-50/60"
        )}
      >
        <div className="flex items-center gap-3">
          <Initials name={order.supplier.name} />
          <div>
            <p className="text-base font-semibold text-slate-900">{order.supplier.name}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{order.poNumber}</span> · ordered {date(order.createdAt)}
            </p>
          </div>
        </div>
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

      <div className="space-y-5 p-5">
        <ol className="grid grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.label} className="flex flex-col items-center gap-1.5 text-center">
              <div className="flex w-full items-center">
                <span className={cn("h-0.5 flex-1", index === 0 ? "invisible" : step.done && steps[index - 1]!.done ? "bg-emerald-500" : "bg-slate-200")} />
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-semibold",
                    step.done
                      ? "border-emerald-500 bg-emerald-500 text-white"
                      : "border-slate-200 bg-white text-slate-400"
                  )}
                >
                  {step.done ? <Check className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span className={cn("h-0.5 flex-1", index === steps.length - 1 ? "invisible" : step.done && steps[index + 1]!.done ? "bg-emerald-500" : "bg-slate-200")} />
              </div>
              <span className={cn("text-xs", step.done ? "font-medium text-slate-800" : "text-slate-400")}>
                {step.label}
              </span>
            </li>
          ))}
        </ol>

        <div className="space-y-3">
          {order.items.map((i) => {
            const percent = Math.min(100, Math.round((i.dispatchedQty / i.quantity) * 100));
            return (
              <div key={i.id} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-slate-900">{i.product.name}</p>
                  <p className="text-xs text-slate-500">
                    <b className="text-slate-800">{i.dispatchedQty}</b> of{" "}
                    {describeQuantity({ ...i, unit: i.product.unitOfMeasure })} dispatched
                  </p>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${percent}%` }} />
                </div>
                {!received && i.dispatchedQty < i.quantity && (
                  <p className="text-xs font-medium text-amber-700">
                    Pending:{" "}
                    {describeAmount(i.quantity - i.dispatchedQty, {
                      ...i,
                      unit: i.product.unitOfMeasure,
                    })}{" "}
                    not dispatched yet
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <dl className="grid gap-3 sm:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.label} className="rounded-lg bg-slate-50 px-3 py-2.5">
              <dt className="flex items-center gap-1.5 text-xs text-slate-500">
                <CalendarClock className="h-3.5 w-3.5" />
                {fact.label}
              </dt>
              <dd className="mt-0.5 text-sm font-semibold text-slate-900">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {order.vendorNote && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <Truck className="mt-0.5 h-4 w-4 shrink-0" />
            {order.vendorNote}
          </p>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Documents</p>
          <div className="flex flex-wrap gap-2">
            {order.documents.map((d) => (
              <a
                key={d.kind}
                href={d.path}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-primary hover:text-primary"
              >
                <FileText className="h-3.5 w-3.5" />
                {d.title}
              </a>
            ))}
          </div>
        </div>

        {!received && (
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <Button
              variant={late ? "primary" : "outline"}
              disabled={call.isPending || ringing}
              onClick={() => call.mutate()}
            >
              {ringing ? <PhoneCall className="h-4 w-4 animate-pulse" /> : <Phone className="h-4 w-4" />}
              {ringing ? "Ringing the vendor..." : "Follow-up call"}
            </Button>
            <span className="text-xs text-slate-500">
              The AI rings the vendor&apos;s phone app and saves the conversation here.
            </span>
          </div>
        )}

        {order.followups.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Calls</p>
            {order.followups.map((f) => {
              const [label, variant] = CALL_STATUS[f.status] ?? [f.status, "warning" as const];
              return (
                <div key={f.id} className="space-y-2 rounded-lg border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-slate-700">
                      {f.automatic ? "Automatic call" : "Call"} · {dateTime(f.createdAt)}
                    </p>
                    <Badge variant={variant}>{label}</Badge>
                  </div>
                  {f.summary && <p className="text-sm text-slate-700">{f.summary}</p>}
                  {Boolean(f.transcript?.length) && (
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-primary">
                        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
                        Conversation
                      </summary>
                      <div className="space-y-2 pt-2">
                        {f.transcript?.map((t, index) => (
                          <p
                            key={index}
                            className={cn(
                              "max-w-[80%] rounded-2xl px-3 py-2 text-xs",
                              t.who === "agent" ? "bg-slate-100 text-slate-800" : "ml-auto bg-navy text-white"
                            )}
                          >
                            {t.text}
                          </p>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
