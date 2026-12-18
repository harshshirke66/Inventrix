import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/session";
import { Logo } from "@/components/logo";

/** Vendors work in the phone app. This only tells one who signed in on the website. */
export default async function VendorPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.role !== "VENDOR") redirect("/");

  return (
    <main className="mx-auto max-w-md space-y-4 p-8 text-center">
      <Logo className="mx-auto h-12" />
      <h1 className="text-xl font-semibold text-slate-900">Use the INVENTRIX app</h1>
      <p className="text-sm text-slate-600">
        Hello {session.name}. Vendor accounts work only in the phone app: open it, choose Vendor and
        sign in with the same email.
      </p>
    </main>
  );
}
