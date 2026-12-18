import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { signSessionToken, verifySessionToken } from "../auth";
import { hashPassword, verifyPassword } from "../password";
import { hasPermission, resolveSignup } from "../rbac";

describe("Authentication & Password Hashing", () => {
  it("hashes and verifies passwords correctly", async () => {
    const hash = await hashPassword("WarehousePass123!");
    assert.notEqual(hash, "WarehousePass123!");
    assert.equal(await verifyPassword("WarehousePass123!", hash), true);
    assert.equal(await verifyPassword("WrongPassword", hash), false);
  });

  it("signs and verifies JWT session tokens", async () => {
    const token = await signSessionToken({
      sub: "user_1",
      email: "admin@inventrix.local",
      name: "System Admin",
      role: "ADMIN",
    });
    const decoded = await verifySessionToken(token);
    assert.notEqual(decoded, null);
    assert.equal(decoded?.sub, "user_1");
    assert.equal(decoded?.role, "ADMIN");
  });

  it("rejects tampered JWT tokens", async () => {
    const decoded = await verifySessionToken("invalid.jwt.token");
    assert.equal(decoded, null);
  });
});

describe("RBAC Permissions", () => {
  it("enforces role-based permissions accurately", () => {
    assert.equal(hasPermission("ADMIN", "users:manage"), true);
    assert.equal(hasPermission("ADMIN", "procurement:approve"), true);

    assert.equal(hasPermission("WAREHOUSE_OPERATOR", "inventory:write"), true);
    assert.equal(hasPermission("WAREHOUSE_OPERATOR", "procurement:approve"), false);
    assert.equal(hasPermission("WAREHOUSE_OPERATOR", "users:manage"), false);

    assert.equal(hasPermission("PROCUREMENT_MANAGER", "procurement:approve"), true);
    assert.equal(hasPermission("PROCUREMENT_MANAGER", "inventory:write"), false);

    assert.equal(hasPermission("WAREHOUSE_MANAGER", "warehouses:write"), true);
    assert.equal(hasPermission("WAREHOUSE_MANAGER", "procurement:approve"), false);
  });
});

describe("Signup role", () => {
  it("treats a request without a role as a public signup, even with an admin signed in", () => {
    assert.deepEqual(resolveSignup({ isBootstrap: false, sessionRole: "ADMIN" }), {
      role: "WAREHOUSE_MANAGER",
      isAdminCreate: false,
    });
  });

  it("lets only an admin choose the role, and makes the first account admin", () => {
    assert.deepEqual(
      resolveSignup({ isBootstrap: false, sessionRole: "ADMIN", requestedRole: "WAREHOUSE_OPERATOR" }),
      { role: "WAREHOUSE_OPERATOR", isAdminCreate: true }
    );
    assert.equal(
      resolveSignup({ isBootstrap: false, requestedRole: "ADMIN" }).role,
      "WAREHOUSE_MANAGER"
    );
    assert.equal(resolveSignup({ isBootstrap: true }).role, "ADMIN");
  });
});
