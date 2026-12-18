export const USER_ROLES = [
  "ADMIN",
  "WAREHOUSE_MANAGER",
  "WAREHOUSE_OPERATOR",
  "PROCUREMENT_MANAGER",
  "VENDOR",
] as const;

/** Roles a workspace can give its own people. A vendor is invited from the supplier list. */
export const STAFF_ROLES = [
  "ADMIN",
  "WAREHOUSE_MANAGER",
  "WAREHOUSE_OPERATOR",
  "PROCUREMENT_MANAGER",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export type Permission =
  | "dashboard:read"
  | "products:read"
  | "products:write"
  | "inventory:read"
  | "inventory:write"
  | "warehouses:read"
  | "warehouses:write"
  | "orders:read"
  | "orders:write"
  | "picking:execute"
  | "suppliers:read"
  | "suppliers:write"
  | "procurement:read"
  | "procurement:write"
  | "procurement:approve"
  | "ai:vision"
  | "ai:forecast"
  | "ai:rag"
  | "users:manage"
  | "audit:read"
  | "vendor:orders";

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  ADMIN: [
    "dashboard:read",
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "warehouses:write",
    "orders:read",
    "orders:write",
    "picking:execute",
    "suppliers:read",
    "suppliers:write",
    "procurement:read",
    "procurement:write",
    "procurement:approve",
    "ai:vision",
    "ai:forecast",
    "ai:rag",
    "users:manage",
    "audit:read",
  ],
  WAREHOUSE_MANAGER: [
    "dashboard:read",
    "products:read",
    "products:write",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "warehouses:write",
    "orders:read",
    "orders:write",
    "picking:execute",
    "suppliers:read",
    "suppliers:write",
    "procurement:read",
    "procurement:write",
    "ai:vision",
    "ai:forecast",
    "ai:rag",
    "audit:read",
  ],
  WAREHOUSE_OPERATOR: [
    "dashboard:read",
    "products:read",
    "inventory:read",
    "inventory:write",
    "warehouses:read",
    "orders:read",
    "picking:execute",
    "ai:vision",
    "ai:rag",
  ],
  PROCUREMENT_MANAGER: [
    "dashboard:read",
    "products:read",
    "inventory:read",
    "suppliers:read",
    "suppliers:write",
    "procurement:read",
    "procurement:write",
    "procurement:approve",
    "ai:forecast",
    "ai:rag",
    "audit:read",
  ],
  // An outside company: its own orders and nothing else in the workspace.
  VENDOR: ["vendor:orders"],
};

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function getRolePermissions(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: "Administrator",
  WAREHOUSE_MANAGER: "Warehouse Manager",
  WAREHOUSE_OPERATOR: "Warehouse Operator",
  PROCUREMENT_MANAGER: "Procurement Manager",
  VENDOR: "Vendor",
};

/**
 * Role for a new account. An admin adding a teammate always names a role; a request without
 * one is a public signup, even if an admin happens to be signed in on that browser. A public
 * signup opens its own workspace and so administers it.
 */
export function resolveSignup(input: {
  sessionRole?: UserRole;
  requestedRole?: UserRole;
}): { role: UserRole; isAdminCreate: boolean } {
  const { sessionRole, requestedRole } = input;
  const isAdminCreate = Boolean(
    requestedRole && sessionRole && hasPermission(sessionRole, "users:manage")
  );
  return { role: isAdminCreate ? requestedRole! : "ADMIN", isAdminCreate };
}
