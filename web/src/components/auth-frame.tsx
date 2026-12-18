import type { ReactNode } from "react";
import { Map, ScanBarcode, ShoppingCart } from "lucide-react";
import { Logo } from "@/components/logo";

const POINTS = [
  { icon: Map, text: "See your warehouse in 2D and 3D" },
  { icon: ScanBarcode, text: "A barcode for every box you store" },
  { icon: ShoppingCart, text: "Low-stock alerts and assisted purchasing" },
];

/** Brand panel beside a sign-in form; only the form on small screens. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-white">
      <aside className="relative hidden w-1/2 flex-col justify-center overflow-hidden bg-navy px-16 text-white lg:flex">
        {/* Echoes the swoosh in the logo. */}
        <div className="absolute -right-40 -top-40 h-[32rem] w-[32rem] rounded-full border-[3rem] border-primary/90" />
        <div className="absolute -bottom-56 -left-32 h-[30rem] w-[30rem] rounded-full border border-white/10" />
        <h2 className="relative max-w-md text-4xl font-bold leading-tight tracking-tight">
          Intelligence behind every inventory.
        </h2>
        <ul className="relative mt-10 space-y-4">
          {POINTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm text-slate-200">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10">
                <Icon className="h-4 w-4 text-red-400" />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </aside>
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
