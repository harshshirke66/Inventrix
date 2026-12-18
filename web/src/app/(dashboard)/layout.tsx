import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getSessionFromRequest } from "@/lib/auth";
import { AppShell } from "@/components/app-shell";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const session = await getSessionFromRequest();
  if (!session) {
    redirect("/login");
  }

  return (
    <AppShell
      user={{
        id: session.sub,
        name: session.name,
        email: session.email,
        role: session.role,
      }}
    >
      {children}
    </AppShell>
  );
}
