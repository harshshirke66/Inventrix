import assert from "node:assert/strict";
import { test } from "node:test";
import { dispatchProgress } from "../order-progress";
import { getRolePermissions, STAFF_ROLES } from "../rbac";

test("dispatch progress adds up every line", () => {
  const line = (quantity: number, dispatchedQty: number) => ({ quantity, dispatchedQty });
  assert.equal(dispatchProgress([line(10, 0), line(5, 0)]).label, "Not dispatched");
  assert.equal(dispatchProgress([line(10, 10), line(5, 0)]).label, "Partly dispatched");
  assert.deepEqual(dispatchProgress([line(10, 10), line(5, 5)]), {
    ordered: 15,
    dispatched: 15,
    label: "Fully dispatched",
  });
});

test("a vendor can reach their own orders and nothing else, and is never a staff role", () => {
  assert.deepEqual(getRolePermissions("VENDOR"), ["vendor:orders"]);
  assert.ok(!(STAFF_ROLES as readonly string[]).includes("VENDOR"));
});
