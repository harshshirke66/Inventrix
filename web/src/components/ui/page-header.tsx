import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border bg-gradient-to-r from-white via-white to-red-50 px-6 py-5 shadow-sm">
      <div className="absolute -right-14 -top-24 h-60 w-60 rounded-full border-[24px] border-primary/5" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </section>
  );
}

export function Loading() {
  return (
    <div className="space-y-3 py-4" role="status" aria-label="Loading">
      {["w-full", "w-5/6", "w-2/3"].map((width) => (
        <div key={width} className={`h-9 animate-pulse rounded-lg bg-slate-100 ${width}`} />
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-card px-4 py-12 text-center">
      <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
        <Icon className="h-6 w-6" />
      </div>
      <div className="text-base font-semibold text-slate-900">{title}</div>
      <div className="mt-1 max-w-sm text-sm text-slate-500">{description}</div>
    </div>
  );
}
