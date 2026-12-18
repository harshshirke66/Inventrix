"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Boxes,
  LayoutDashboard,
  Package,
  Warehouse,
  ArrowLeftRight,
  ClipboardList,
  Truck,
  PhoneCall,
  Users,
  LogOut,
  ShieldCheck,
  Menu,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hasPermission, ROLE_LABELS, type Permission, type UserRole } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api-client";

interface NavItem {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  permission: Permission;
  section: "Operations" | "Warehouse" | "Administration";
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Operations",
    href: "/",
    icon: LayoutDashboard,
    permission: "dashboard:read",
    section: "Operations",
  },
  {
    label: "Orders & Picking",
    href: "/orders",
    icon: ClipboardList,
    permission: "orders:read",
    section: "Operations",
  },
  {
    label: "Products",
    href: "/products",
    icon: Package,
    permission: "products:read",
    section: "Warehouse",
  },
  {
    label: "Inventory",
    href: "/inventory",
    icon: ArrowLeftRight,
    permission: "inventory:read",
    section: "Warehouse",
  },
  {
    label: "Warehouses",
    href: "/warehouses",
    icon: Warehouse,
    permission: "warehouses:read",
    section: "Warehouse",
  },
  {
    label: "Suppliers",
    href: "/suppliers",
    icon: Truck,
    permission: "suppliers:read",
    section: "Warehouse",
  },
  {
    label: "AI Procurement",
    href: "/procurement",
    icon: PhoneCall,
    permission: "procurement:read",
    section: "Operations",
  },
  {
    label: "User Access",
    href: "/settings/users",
    icon: Users,
    permission: "users:manage",
    section: "Administration",
  },
];

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export function AppShell({ user, children }: { user: AppShellUser; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const visibleNav = NAV_ITEMS.filter((item) => hasPermission(user.role, item.permission));
  const sections = ["Operations", "Warehouse", "Administration"] as const;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b px-4">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Boxes className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-900">INVENTRIX</div>
            <div className="text-[11px] text-slate-500">Warehouse Intelligence</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto p-3">
        {sections.map((section) => {
          const items = visibleNav.filter((i) => i.section === section);
          if (!items.length) return null;
          return (
            <div key={section}>
              <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                {section}
              </div>
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-primary/10 text-primary"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t p-3">
        <Link
          href="/settings/profile"
          onClick={() => setMobileOpen(false)}
          className="mb-2.5 block space-y-1 rounded-md p-2 transition-colors hover:bg-slate-100"
        >
          <div className="truncate text-xs font-medium text-slate-900">{user.name}</div>
          <div className="truncate text-[11px] text-slate-500">{user.email}</div>
          <Badge variant="outline" className="mt-1 gap-1 text-[10px]">
            <ShieldCheck className="h-3 w-3 text-primary" />
            {ROLE_LABELS[user.role]}
          </Badge>
        </Link>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start gap-2 text-slate-600"
          onClick={handleLogout}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r lg:block">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 border-r shadow-lg">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="flex h-14 items-center justify-between border-b bg-white px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Menu className="h-4 w-4" />
            Menu
          </button>
          <span className="text-sm font-semibold text-slate-900">INVENTRIX</span>
          <Badge variant="outline" className="text-[10px]">
            {ROLE_LABELS[user.role]}
          </Badge>
        </header>

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-7xl p-4 sm:p-6">{children}</div>
        </main>
      </div>
    </div>
  );
}
