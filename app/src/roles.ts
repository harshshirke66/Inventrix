import { useAuth } from "./auth";
import type { User } from "./auth";

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrator",
  WAREHOUSE_MANAGER: "Warehouse Manager",
  WAREHOUSE_OPERATOR: "Warehouse Operator",
  PROCUREMENT_MANAGER: "Procurement Manager",
  VENDOR: "Vendor",
};

/** The choices on the sign-in screen, and which account roles each one covers. */
export const SIGN_IN_AS = [
  { value: "admin", label: "Admin", roles: ["ADMIN"] },
  {
    value: "manager",
    label: "Manager",
    roles: ["WAREHOUSE_MANAGER", "WAREHOUSE_OPERATOR", "PROCUREMENT_MANAGER"],
  },
  { value: "vendor", label: "Vendor", roles: ["VENDOR"] },
] as const;

export type SignInAs = (typeof SIGN_IN_AS)[number]["value"];

/** What each role gets in the app, from the same permissions the server enforces. */
export function accessOf(user: User | null) {
  const can = (permission: string) => Boolean(user?.permissions?.includes(permission));
  const vendor = user?.role === "VENDOR";
  return {
    vendor,
    /** Looking up stock and missing items. */
    warehouse: can("inventory:read"),
    scan: can("inventory:write"),
    /** Ordering from vendors and following their dispatch. */
    buying: can("procurement:write"),
  };
}

export const useAccess = () => accessOf(useAuth().user);
