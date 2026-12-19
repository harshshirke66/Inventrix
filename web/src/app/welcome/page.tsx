import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Link2, Mic, Phone, PhoneOff, ScanBarcode, ShieldCheck, Truck } from "lucide-react";
import { Logo } from "@/components/logo";
import { HeroScene } from "@/components/hero-scene";
import { RoleShowcase } from "@/components/role-showcase";

export const metadata: Metadata = {
  title: "Inventrix — know which shelf every box is on",
  description:
    "Warehouse software with a 2D and 3D floor map, a barcode for every box, a phone app for workers and vendors, and follow-up calls on late orders.",
};

/** A stripe of bars, used as a decoration. */
function Bars({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={`[background-image:repeating-linear-gradient(90deg,currentColor_0_2px,transparent_2px_5px,currentColor_5px_9px,transparent_9px_11px,currentColor_11px_12px,transparent_12px_17px)] ${className}`}
    />
  );
}

function Heading({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="reveal mx-auto max-w-3xl text-center">
      <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">{eyebrow}</p>
      <h2 className="mt-4 text-4xl font-extrabold tracking-tight sm:text-5xl">{title}</h2>
      {text && <p className="mt-4 text-lg leading-relaxed text-slate-600">{text}</p>}
    </div>
  );
}

const FOOTER_LINKS: Array<{ title: string; links: Array<[string, string]> }> = [
  { title: "Explore", links: [["How it works", "#flow"], ["Who uses it", "#people"], ["Paperwork", "#records"]] },
  { title: "Get started", links: [["Create workspace", "/register"], ["Sign in", "/login"]] },
];

const CARTONS = [
  { size: 44, red: false }, { size: 36, red: false }, { size: 52, red: true }, { size: 40, red: false },
  { size: 48, red: false }, { size: 34, red: false }, { size: 46, red: false }, { size: 38, red: false },
  { size: 50, red: false }, { size: 42, red: false }, { size: 36, red: false }, { size: 48, red: false },
];

const card = "rounded-2xl bg-white p-5 shadow-xl shadow-slate-900/10";

const STEPS: Array<{ title: string; text: string; stage: string; visual: ReactNode }> = [
  {
    title: "Order from your vendor",
    text: "Pick the product, the quantity and the date you need it by. The vendor gets an email and sees the order in the app, along with the purchase order.",
    stage: "from-amber-100 to-orange-50",
    visual: (
      <div className={card}>
        <div className="flex items-center gap-4">
          <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Truck className="h-7 w-7" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-mono text-xs text-slate-400">PO-4471</p>
            <p className="truncate text-lg font-bold">Cooking oil, 5 L</p>
            <p className="text-sm text-slate-500">Sharma Traders</p>
          </div>
          <p className="text-right text-4xl font-extrabold tabular-nums">
            40<span className="block text-xs font-medium text-slate-400">boxes</span>
          </p>
        </div>
        <div className="mt-5 grid grid-cols-4 gap-1.5 text-center text-[11px] font-semibold">
          {["Ordered", "Sent", "On the way", "Received"].map((stage, i) => (
            <div key={stage}>
              <span className={`block h-1.5 rounded-full ${i === 0 ? "bg-primary" : "bg-slate-200"}`} />
              <span className={`mt-1.5 block ${i === 0 ? "text-slate-900" : "text-slate-400"}`}>{stage}</span>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    title: "Let the follow-up call happen",
    text: "When an order runs late, Inventrix rings the vendor in the app and asks what has left, what is still pending and when it will arrive. The answer is written onto the order.",
    stage: "from-rose-100 to-red-50",
    visual: (
      <div className="mx-auto max-w-xs rounded-[2rem] bg-[#111a2e] p-5 text-white shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary">
            <Phone className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-bold">Sharma Traders</p>
            <p className="text-xs text-emerald-300">Follow-up on PO-4471</p>
          </div>
        </div>
        <div aria-hidden className="mt-5 flex h-10 items-center justify-center gap-1">
          {[14, 26, 38, 22, 32, 16, 40, 28, 18, 34, 24, 12].map((h, i) => (
            <span
              key={i}
              style={{ height: h, animationDelay: `${i * 0.09}s` }}
              className="w-1.5 animate-pulse rounded-full bg-red-400 motion-reduce:animate-none"
            />
          ))}
        </div>
        <div className="mt-4 space-y-2 text-sm">
          <p className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-white/10 px-3 py-2">How many boxes have you sent?</p>
          <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-white px-3 py-2 text-slate-900">25 today, 15 on Monday.</p>
        </div>
        <div className="mt-5 flex justify-center gap-5">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10"><Mic className="h-5 w-5" /></span>
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary"><PhoneOff className="h-5 w-5" /></span>
        </div>
      </div>
    ),
  },
  {
    title: "Receive it, box by box",
    text: "Goods go into a bin and every box gets its own barcode to print. A worker scans it with their phone, so you know it really reached the shelf.",
    stage: "from-emerald-100 to-teal-50",
    visual: (
      <div className="relative mx-auto max-w-xs">
        <div className={`${card} -rotate-3 text-center`}>
          <p className="text-base font-bold">Cooking oil, 5 L</p>
          <p className="text-xs text-slate-400">Box 7 of 40</p>
          <div className="relative mt-4">
            <Bars className="h-20 w-full text-slate-900" />
            <span className="absolute inset-x-[-12px] top-1/2 h-0.5 bg-primary shadow-[0_0_12px_2px_rgba(218,27,44,0.7)]" />
          </div>
          <p className="mt-2 font-mono text-xs tracking-widest text-slate-500">SKU-204518-0007</p>
        </div>
        <p className="absolute -bottom-4 -right-2 flex rotate-3 items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          <ScanBarcode className="h-4 w-4" /> Checked in
        </p>
      </div>
    ),
  },
  {
    title: "Find it without walking the aisles",
    text: "Search a product and the map points at the rack. If a box turns up missing, AI Detective suggests where to look first.",
    stage: "from-sky-100 to-indigo-50",
    visual: (
      <div className={card}>
        <div className="flex gap-3">
          {["R1", "R2", "R3", "R4"].map((rack) => (
            <div key={rack} className="flex-1 space-y-1.5 text-center">
              <p className={`text-xs font-extrabold ${rack === "R3" ? "text-primary" : "text-slate-400"}`}>{rack}</p>
              {[1, 2, 3, 4].map((shelf) => {
                const lit = rack === "R3" && shelf === 2;
                return (
                  <span
                    key={shelf}
                    className={`block rounded-md py-2.5 text-xs font-bold ${
                      lit
                        ? "bg-primary text-white ring-4 ring-primary/25"
                        : rack === "R3"
                          ? "bg-red-50 text-red-300"
                          : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {shelf}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
        <p className="mt-4 rounded-lg bg-navy px-3 py-2 text-center text-sm font-semibold text-white">
          Rack R3, shelf 2
        </p>
      </div>
    ),
  },
];

const PAPERS = [
  { name: "Purchase order", bar: "bg-primary", turn: "-rotate-6" },
  { name: "Delivery challan", bar: "bg-amber-500", turn: "rotate-3" },
  { name: "Tax invoice", bar: "bg-emerald-600", turn: "-rotate-2" },
  { name: "Goods receipt note", bar: "bg-navy", turn: "rotate-6" },
];

const primaryLink =
  "inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-white hover:bg-primary/90";
export default function WelcomePage() {
  return (
    <div className="min-h-screen scroll-smooth bg-[#faf8f5] text-slate-900">
      <header className="border-b border-slate-900/10">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-4 px-5">
          <Logo className="h-9 sm:h-11" />
          <nav className="hidden gap-8 text-sm font-medium text-slate-600 md:flex">
            <a href="#flow" className="hover:text-primary">How it works</a>
            <a href="#people" className="hover:text-primary">Who uses it</a>
            <a href="#records" className="hover:text-primary">Paperwork</a>
          </nav>
          <div className="flex items-center gap-4">
            <Link href="/login" className="text-sm font-semibold hover:text-primary">Sign in</Link>
            <Link href="/register" className="hidden rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white hover:opacity-90 sm:block">
              Create workspace
            </Link>
          </div>
        </div>
      </header>

      <main>
        <HeroScene>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-primary">Warehouse, in full view</p>
          <h1 className="mt-4 text-5xl font-extrabold leading-[1.02] tracking-tight sm:text-7xl">
            Ask for a box.
            <br />
            <span className="text-primary">Get the shelf.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-slate-600">
            Inventrix maps your warehouse, gives each box its own barcode and chases vendors when an
            order is late.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/register" className={primaryLink}>
              Set up your warehouse <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <p className="mt-5 text-sm text-slate-500">
            Start from a blueprint or photos, or just type in your rack counts.
          </p>
        </HeroScene>

        <section id="flow" className="scroll-mt-8 px-5 py-24">
          <Heading eyebrow="How it works" title="From the order to the shelf" text="One order, followed all the way through." />
          <ol className="relative mx-auto mt-16 max-w-6xl space-y-10">
            {/* The line the four stops hang on. */}
            <span aria-hidden className="absolute bottom-10 left-1/2 top-10 hidden w-px border-l-2 border-dashed border-primary/30 md:block" />
            {STEPS.map((step, index) => (
              <li key={step.title} className="reveal relative grid items-center gap-6 md:grid-cols-2 md:gap-24">
                <span className="absolute left-1/2 top-1/2 z-10 hidden h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-[#faf8f5] bg-primary text-lg font-extrabold text-white shadow-lg md:flex">
                  {index + 1}
                </span>
                <div className={index % 2 ? "md:order-2" : "md:text-right"}>
                  <p className="text-sm font-bold text-primary md:hidden">Step {index + 1}</p>
                  <h3 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{step.title}</h3>
                  <p className={`mt-3 max-w-md leading-relaxed text-slate-600 ${index % 2 ? "" : "md:ml-auto"}`}>{step.text}</p>
                </div>
                <figure className={`rounded-3xl bg-gradient-to-br p-6 sm:p-10 ${step.stage}`}>
                  {step.visual}
                  <figcaption className="mt-6 text-center text-[10px] font-bold uppercase tracking-[0.3em] text-slate-500">Example</figcaption>
                </figure>
              </li>
            ))}
          </ol>
        </section>

        <section id="people" className="scroll-mt-8 bg-white px-5 py-24">
          <Heading eyebrow="Who uses it" title="Four people, four screens" text="Pick a role to see what lands in front of them." />
          <RoleShowcase />
        </section>

        <section id="records" className="scroll-mt-8 px-5 py-24">
          <Heading eyebrow="Paperwork" title="Documents write themselves" text="They are made from the order, so nobody types the same numbers twice." />
          <ul className="reveal mx-auto mt-16 flex max-w-5xl flex-wrap justify-center gap-6">
            {PAPERS.map((paper) => (
              <li key={paper.name} className={`flex h-64 w-48 flex-col rounded-xl border bg-white p-4 shadow-xl shadow-slate-900/10 transition duration-300 hover:-translate-y-2 hover:rotate-0 ${paper.turn}`}>
                <span className={`h-2 w-12 rounded-full ${paper.bar}`} />
                <p className="mt-4 text-base font-extrabold leading-tight">{paper.name}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-400">PO-4471</p>
                <div aria-hidden className="mt-4 space-y-2">
                  {["w-full", "w-5/6", "w-full", "w-2/3", "w-3/4"].map((width, i) => (
                    <span key={i} className={`block h-1.5 rounded-full bg-slate-100 ${width}`} />
                  ))}
                </div>
                <Bars className="mt-auto h-6 w-24 text-slate-800" />
              </li>
            ))}
          </ul>

          <div className="reveal mx-auto mt-16 max-w-4xl rounded-3xl border bg-white p-8">
            <p className="flex items-center justify-center gap-2 text-center text-lg font-extrabold">
              <ShieldCheck className="h-6 w-6 text-emerald-600" />
              And nobody can quietly change the past
            </p>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-relaxed text-slate-600">
              Key steps are fingerprinted on the Polygon test network, so a later edit shows up when the order is verified.
            </p>
            <ol className="mt-6 flex flex-col items-center justify-center gap-2 sm:flex-row">
              {["Order", "Dispatch", "Call", "Receipt"].map((block, i) => (
                <li key={block} className="flex flex-col items-center gap-2 sm:flex-row">
                  {i > 0 && <Link2 aria-hidden className="h-4 w-4 rotate-90 text-slate-300 sm:rotate-0" />}
                  <span className="rounded-xl border-2 border-emerald-200 bg-emerald-50 px-5 py-2.5 text-sm font-bold text-emerald-800">{block}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="px-5 pb-10">
          <div className="reveal relative mx-auto max-w-6xl overflow-hidden rounded-[2.5rem] bg-primary px-6 py-16 text-center text-white">
            <Bars className="absolute inset-x-0 top-0 h-5 text-white/30" />
            <Bars className="absolute inset-x-0 bottom-0 h-5 text-white/30" />
            <h2 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Put your first rack on the map.</h2>
            <p className="mx-auto mt-4 max-w-lg text-white/85">Start from a blueprint, a few photos or just your rack counts.</p>
            <Link href="/register" className="mt-8 inline-flex h-12 items-center gap-2 rounded-lg bg-white px-7 text-sm font-bold text-primary hover:bg-red-50">
              Create workspace <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="overflow-hidden border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-10 pt-14 sm:grid-cols-[2fr_1fr_1fr]">
          <div>
            <Logo className="h-10" />
            <p className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
              Intelligence behind <span className="text-primary">every inventory.</span>
            </p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-500">
              A floor map, a barcode on every box and a follow-up on every late order.
            </p>
          </div>
          {FOOTER_LINKS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-slate-400">{group.title}</p>
              <ul className="mt-4 space-y-3 text-sm font-semibold text-slate-700">
                {group.links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="inline-flex items-center gap-1.5 hover:text-primary">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* Cartons riding a conveyor. The row is repeated so the loop has no seam. */}
        <div aria-hidden className="relative">
          <div className="flex w-max items-end motion-safe:animate-[belt_28s_linear_infinite]">
            {[...CARTONS, ...CARTONS].map((carton, i) => (
              <div key={i} className="flex w-40 justify-center">
                <span
                  className={`relative block rounded-t-md ${carton.red ? "bg-primary" : "bg-[#d2a870]"}`}
                  style={{ width: carton.size, height: carton.size }}
                >
                  <span className="absolute inset-y-0 left-1/2 w-2 -translate-x-1/2 bg-white/40" />
                  <Bars className="absolute bottom-1.5 left-1.5 h-3 w-5 bg-white text-slate-900" />
                </span>
              </div>
            ))}
          </div>
          <div className="h-1 bg-primary" />
          <div className="h-5 bg-[#26345c] [background-image:radial-gradient(circle,#9aa3b8_5px,transparent_6px)] [background-position:center] [background-size:40px_20px]" />
        </div>

        <div className="bg-slate-50">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-4 text-xs text-slate-500">
            <p>© 2026 Inventrix</p>
            <p>
              Built for <span className="font-bold text-slate-800">Srujan 2026</span>
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
