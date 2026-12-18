"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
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
  Radar,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { hasPermission, ROLE_LABELS, type Permission, type UserRole } from "@/lib/rbac";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api-client";
import { Logo } from "@/components/logo";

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
    label: "AI Detective",
    href: "/misplaced",
    icon: Radar,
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
    label: "Vendors",
    href: "/suppliers",
    icon: Truck,
    permission: "suppliers:read",
    section: "Warehouse",
  },
  {
    label: "Restock & Receive",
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
      <div className="flex h-20 items-center justify-between border-b px-5">
        <Link href="/" className="block">
          <Logo className="h-12" />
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

      <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-4">
        {sections.map((section) => {
          const items = visibleNav.filter((i) => i.section === section);
          if (!items.length) return null;
          return (
            <div key={section}>
              <div className="mb-2 flex items-center gap-2 px-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                {section}
                <span className="h-px flex-1 bg-slate-100" />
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
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex items-center gap-3 rounded-xl p-1 text-sm font-semibold transition-all",
                        active
                          ? "bg-red-50 text-primary"
                          : "text-slate-600 hover:bg-slate-100 hover:text-navy"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
                          active ? "bg-white text-primary shadow-sm" : "bg-slate-100 text-slate-500 group-hover:bg-white"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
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
        <div className="rounded-2xl border bg-slate-50 p-3">
          <Link
            href="/settings/profile"
            onClick={() => setMobileOpen(false)}
            title="Account & security"
            className="flex items-center gap-3"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-base font-bold uppercase text-primary">
              {user.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("")}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold text-slate-900">{user.name}</span>
              <span className="block truncate text-xs text-slate-500">{user.email}</span>
            </span>
          </Link>
          <div className="mt-3 flex items-center justify-between gap-2 border-t pt-3">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <ShieldCheck className="h-4 w-4 text-primary" />
              {ROLE_LABELS[user.role]}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-lg border bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-primary"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r lg:block">{sidebarContent}</aside>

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
          <Logo className="h-8" />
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
