import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AI_LIMITS, takeAiTurn, type UsageLog } from "../limits";

/** An in-memory stand-in for the audit log. */
function memoryLog() {
  const rows = new Map<string, { action: string; orgId: string }>();
  let next = 0;
  const log: UsageLog = {
    async create({ data }) {
      const id = String(next++);
      rows.set(id, { action: data.action, orgId: data.userId.split(":")[0]! });
      return { id };
    },
    async count({ where }) {
      const { action, user } = where as { action: string; user?: { orgId: string } };
      return [...rows.values()].filter(
        (r) => r.action === action && (!user || r.orgId === user.orgId)
      ).length;
    },
    async delete({ where }) {
      rows.delete(where.id);
    },
  };
  return { log, rows };
}

const who = (orgId: string) => ({ orgId, userId: `${orgId}:admin` });

describe("AI limits", () => {
  it("stops a workspace at its daily ceiling, even when requests arrive together", async () => {
    const { log, rows } = memoryLog();
    const max = AI_LIMITS.AI_MAP.workspace;
    const results = await Promise.all(
      Array.from({ length: max * 3 }, () => takeAiTurn("AI_MAP", who("a"), log))
    );
    assert.ok(results.filter(Boolean).length <= max);
    assert.ok(rows.size <= max);
  });

  it("lets exactly the ceiling through one at a time, and leaves other workspaces alone", async () => {
    const { log } = memoryLog();
    for (let i = 0; i < AI_LIMITS.AI_CALL.workspace; i++) {
      assert.equal(await takeAiTurn("AI_CALL", who("a"), log), true);
    }
    assert.equal(await takeAiTurn("AI_CALL", who("a"), log), false);
    assert.equal(await takeAiTurn("AI_CALL", who("b"), log), true);
  });

  it("has a ceiling across all workspaces", async () => {
    const { log } = memoryLog();
    let allowed = 0;
    for (let i = 0; i < AI_LIMITS.AI_CALL.total + 10; i++) {
      if (await takeAiTurn("AI_CALL", who(`org${i}`), log)) allowed++;
    }
    assert.equal(allowed, AI_LIMITS.AI_CALL.total);
  });
});
