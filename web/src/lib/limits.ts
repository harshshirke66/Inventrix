import { prisma } from "@/lib/db";

const DAY_MS = 24 * 3_600_000;

/**
 * Daily ceilings on the work that spends AI quota. "workspace" is one organisation;
 * "total" covers everyone, because anyone can register a new workspace.
 */
export const AI_LIMITS = {
  AI_MAP: { workspace: 15, total: 100 },
  AI_CALL: { workspace: 20, total: 60 },
} as const;

export interface UsageLog {
  create(args: {
    data: { userId: string; action: string; entityType: string; entityId: string };
  }): Promise<{ id: string }>;
  count(args: { where: object }): Promise<number>;
  delete(args: { where: { id: string } }): Promise<unknown>;
}

/**
 * Records one use and says whether it fits under every ceiling. It records before counting,
 * so that requests sent all at once cannot slip past together. A refused use is removed.
 * Returns the record's id, or null when a ceiling is reached.
 */
export async function takeTurn(
  use: { userId: string; action: string },
  ceilings: Array<{ where: object; max: number }>,
  windowMs = DAY_MS,
  log: UsageLog = prisma.auditLog
) {
  const { id } = await log.create({
    data: { ...use, entityType: "user", entityId: use.userId },
  });
  const since = { gte: new Date(Date.now() - windowMs) };
  for (const { where, max } of ceilings) {
    if ((await log.count({ where: { ...where, action: use.action, createdAt: since } })) > max) {
      await log.delete({ where: { id } });
      return null;
    }
  }
  return id;
}

/** Whether this workspace may spend one more AI request of this kind today. */
export async function takeAiTurn(
  kind: keyof typeof AI_LIMITS,
  who: { userId: string; orgId: string },
  log?: UsageLog
) {
  const limit = AI_LIMITS[kind];
  const id = await takeTurn(
    { userId: who.userId, action: kind },
    [
      { where: { user: { orgId: who.orgId } }, max: limit.workspace },
      { where: {}, max: limit.total },
    ],
    DAY_MS,
    log
  );
  return id !== null;
}
