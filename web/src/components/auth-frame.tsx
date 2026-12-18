import type { ReactNode } from "react";
import { Map, PhoneCall, ScanBarcode } from "lucide-react";
import { Logo } from "@/components/logo";
import { WarehouseArt } from "@/components/warehouse-art";

/** Cards that drift around the drawing, one for each thing the product does. */
const CHIPS = [
  { icon: ScanBarcode, title: "Scan", text: "Every box has a barcode", tone: "bg-emerald-50 text-emerald-600", at: "left-0 top-2", delay: "0s" },
  { icon: Map, title: "Locate", text: "2D and 3D warehouse map", tone: "bg-blue-50 text-blue-600", at: "right-0 top-16", delay: "1.3s" },
  { icon: PhoneCall, title: "Follow up", text: "AI calls your vendors", tone: "bg-red-50 text-red-600", at: "bottom-0 left-4", delay: "2.6s" },
];

/** The drawing and headline shown beside the sign-in and sign-up forms. */
export function BrandPanel({ compact = false }: { compact?: boolean }) {
  return (
      <aside
      className={`sticky top-0 hidden h-screen flex-col justify-center overflow-hidden bg-gradient-to-br from-[#fff5f5] via-[#f7f8fc] to-[#eaf0fb] py-8 ${
        compact ? "w-[34%] px-8 xl:flex" : "w-[58%] px-10 lg:flex xl:px-16"
      }`}
    >
        {/* Soft glows and a dotted floor behind the drawing. */}
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-blue-400/20 blur-3xl" />
        <div className="absolute inset-0 bg-[radial-gradient(#c9d1e3_1px,transparent_1px)] opacity-50 [background-size:22px_22px]" />

        <div className="relative mx-auto w-full max-w-2xl">
          <h2 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-slate-900 xl:text-5xl">
            Every box.
            <br />
            Every shelf.{" "}
            <span className="bg-gradient-to-r from-primary to-orange-500 bg-clip-text text-transparent">
              Found.
            </span>
          </h2>
          <p className="mt-3 text-base text-slate-500">Intelligence behind every inventory.</p>

          <div className="relative mt-4 px-6">
            <div className="mx-auto max-w-[min(100%,62vh)]">
              <WarehouseArt />
            </div>
            {!compact && CHIPS.map(({ icon: Icon, title, text, tone, at, delay }) => (
              <div
                key={title}
                style={{ animationDelay: delay }}
                className={`absolute ${at} flex animate-[float_4s_ease-in-out_infinite] items-center gap-3 rounded-2xl border border-white bg-white/80 py-2.5 pl-2.5 pr-4 shadow-xl shadow-slate-900/10 backdrop-blur motion-reduce:animate-none`}
              >
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-slate-900">{title}</span>
                  <span className="block text-xs text-slate-500">{text}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      </aside>
  );
}

/** Brand panel beside a sign-in form; only the form on small screens. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-white">
      <BrandPanel />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="flex justify-center">
            <Logo className="h-20" />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
