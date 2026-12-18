"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Check, MapPin, Phone, ScanBarcode, Smartphone, Truck, UserCog, Warehouse } from "lucide-react";

const row = "flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm";

/** A phone with one role's screen in it: side buttons, status bar, island and home bar. */
function PhoneFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="relative mx-auto h-[31rem] w-[15.5rem]">
      <span aria-hidden className="absolute -left-[3px] top-24 h-10 w-[3px] rounded-l bg-slate-800" />
      <span aria-hidden className="absolute -left-[3px] top-36 h-16 w-[3px] rounded-l bg-slate-800" />
      <span aria-hidden className="absolute -right-[3px] top-32 h-20 w-[3px] rounded-r bg-slate-800" />
      <div className="h-full rounded-[2.75rem] bg-slate-900 p-[9px] shadow-2xl shadow-slate-900/40 ring-1 ring-inset ring-slate-600">
        <div className="relative flex h-full flex-col overflow-hidden rounded-[2.2rem] bg-slate-50 text-slate-900">
          <div className="flex items-center justify-between px-6 pt-3 text-[11px] font-bold">
            <span>9:41</span>
            <span aria-hidden className="flex items-end gap-[2px]">
              {[4, 6, 8, 10].map((h) => (
                <span key={h} style={{ height: h }} className="w-[3px] rounded-sm bg-slate-900" />
              ))}
              <span className="ml-1.5 h-[10px] w-5 rounded-[3px] border border-slate-900 p-[1px]">
                <span className="block h-full w-3/4 rounded-[1px] bg-slate-900" />
              </span>
            </span>
          </div>
          <span aria-hidden className="absolute left-1/2 top-2 h-6 w-20 -translate-x-1/2 rounded-full bg-slate-900" />
          <div className="flex-1 space-y-2.5 px-3.5 pt-6">
            <p className="pb-1 text-lg font-extrabold">{title}</p>
            {children}
          </div>
          <span aria-hidden className="mx-auto mb-2 h-1 w-24 rounded-full bg-slate-900" />
        </div>
      </div>
    </div>
  );
}

/** A browser window, for the roles that work at a desk. */
function Desk({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="w-full overflow-hidden rounded-2xl border bg-slate-50 text-slate-900 shadow-xl">
      <div className="flex items-center gap-1.5 bg-navy px-4 py-3">
        {["bg-red-400", "bg-amber-400", "bg-emerald-400"].map((dot) => (
          <span key={dot} className={`h-2.5 w-2.5 rounded-full ${dot}`} />
        ))}
      </div>
      <div className="min-h-[18rem] space-y-2.5 p-5">
        <p className="text-base font-extrabold">{title}</p>
        {children}
      </div>
    </div>
  );
}

const ROLES = [
  {
    role: "Admin",
    where: "On the web",
    icon: UserCog,
    line: "Sets the whole place up.",
    does: ["Draws the warehouse from a blueprint or photos", "Adds people, one by one or from a CSV", "Sees every order, box and record"],
    screen: (
      <Desk title="People">
        {[["Priya Nair", "Warehouse manager"], ["Amit Verma", "Worker"], ["Sharma Traders", "Vendor"]].map(([name, job]) => (
          <p key={name} className={row}>
            <span className="font-semibold">{name}</span>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold">{job}</span>
          </p>
        ))}
        <p className="rounded-xl bg-primary py-2.5 text-center text-sm font-bold text-white">Add person</p>
      </Desk>
    ),
  },
  {
    role: "Warehouse manager",
    where: "Web and phone",
    icon: Warehouse,
    line: "Keeps the shelves full and correct.",
    does: ["Adds, moves and counts stock", "Orders from vendors and tracks what is pending", "Picks customer orders and receives goods"],
    screen: (
      <Desk title="Today">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["12", "to pick"], ["3", "arriving"], ["2", "low"]].map(([n, label]) => (
            <p key={label} className="rounded-xl border border-slate-200 bg-white py-3">
              <span className="block text-2xl font-extrabold">{n}</span>
              <span className="text-xs text-slate-500">{label}</span>
            </p>
          ))}
        </div>
        <p className={row}><span>Cooking oil, 5 L</span><span className="font-bold text-amber-600">15 pending</span></p>
        <p className={row}><span>Basmati rice, 25 kg</span><span className="font-bold text-emerald-600">Received</span></p>
      </Desk>
    ),
  },
  {
    role: "Worker",
    where: "On the phone",
    icon: Smartphone,
    line: "Scans, finds and reports.",
    does: ["Scans a box to check it in", "Sees on the map where a product sits", "Reports what is missing from its place"],
    screen: (
      <PhoneFrame title="Scan a box">
        <div className="relative flex h-32 items-center justify-center rounded-2xl bg-navy text-white">
          <ScanBarcode className="h-16 w-16" />
          <span className="absolute inset-x-4 top-1/2 h-0.5 animate-pulse bg-primary shadow-[0_0_10px_2px_rgba(218,27,44,0.8)]" />
        </div>
        <p className={row}><span className="font-semibold">Cooking oil, 5 L</span><Check className="h-4 w-4 text-emerald-600" /></p>
        <p className={row}><span className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-primary" />Rack R3, shelf 2</span></p>
        <p className="rounded-xl bg-primary py-2.5 text-center text-sm font-bold text-white">Check in</p>
      </PhoneFrame>
    ),
  },
  {
    role: "Vendor",
    where: "On the phone",
    icon: Truck,
    line: "Sees your order and says where it is.",
    does: ["Gets the order and its purchase order", "Updates how many have been dispatched", "Answers the follow-up call in the app"],
    screen: (
      <PhoneFrame title="Your orders">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="font-mono text-[11px] text-slate-400">PO-4471</p>
          <p className="text-sm font-bold">Cooking oil, 5 L</p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-[62%] rounded-full bg-emerald-500" />
          </div>
          <p className="mt-1.5 text-xs text-slate-500">25 of 40 boxes sent</p>
        </div>
        <p className="rounded-xl bg-navy py-2.5 text-center text-sm font-bold text-white">Update dispatch</p>
        <p className="flex items-center gap-3 rounded-xl bg-emerald-600 px-3 py-3 text-sm font-bold text-white">
          <Phone className="h-5 w-5 animate-bounce motion-reduce:animate-none" />
          Inventrix is calling
        </p>
        <div className="grid grid-cols-2 gap-2 text-center text-xs font-bold">
          {["Purchase order", "Invoice"].map((paper) => (
            <p key={paper} className="rounded-xl border border-slate-200 bg-white py-2.5">{paper}</p>
          ))}
        </div>
        <p className={row}><span>Detergent, 1 kg</span><span className="text-xs font-bold text-emerald-600">Delivered</span></p>
      </PhoneFrame>
    ),
  },
];

export function RoleShowcase() {
  const [active, setActive] = useState(0);
  const [touched, setTouched] = useState(false);
  const current = ROLES[active]!;

  // Turns through the roles until the visitor chooses one.
  useEffect(() => {
    if (touched || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => setActive((i) => (i + 1) % ROLES.length), 4500);
    return () => clearInterval(timer);
  }, [touched]);

  return (
    <div className="mx-auto mt-14 max-w-6xl overflow-hidden rounded-[2rem] border-2 border-navy bg-white text-slate-900 shadow-xl shadow-slate-900/10">
      <div className="grid grid-cols-2 border-b-2 border-navy bg-[#faf8f5] lg:grid-cols-4">
        {ROLES.map(({ role, where, icon: Icon }, index) => (
          <button
            key={role}
            type="button"
            aria-pressed={index === active}
            onClick={() => {
              setActive(index);
              setTouched(true);
            }}
            className={`relative flex items-center gap-3 px-4 py-5 text-left transition-colors ${
              index === active ? "bg-white" : "text-slate-500 hover:bg-white/60 hover:text-slate-900"
            }`}
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${index === active ? "bg-primary text-white" : "bg-slate-900/5"}`}>
              <Icon className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-bold leading-tight">{role}</span>
              <span className="block text-xs opacity-60">{where}</span>
            </span>
            {index === active && <span className="absolute inset-x-0 bottom-0 h-1 bg-primary" />}
          </button>
        ))}
      </div>

      <div className="grid items-center gap-10 bg-gradient-to-br from-white via-white to-red-50 p-6 sm:p-12 lg:grid-cols-2">
        <div>
          <h3 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">{current.line}</h3>
          <ul className="mt-8 space-y-4">
            {current.does.map((item) => (
              <li key={item} className="flex gap-3 text-slate-600">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100">
                  <Check className="h-3.5 w-3.5 text-primary" />
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        {/* Keyed so each screen rises in afresh. */}
        <div key={current.role} className="flex min-h-[31rem] animate-[rise_0.45s_ease-out] items-center motion-reduce:animate-none">
          {current.screen}
        </div>
      </div>
    </div>
  );
}
