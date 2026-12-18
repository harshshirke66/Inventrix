import { prisma } from "@/lib/db";
import { getSessionFromRequest, type SessionPayload } from "@/lib/auth";
import type { UserRole } from "@/lib/rbac";

export type CurrentSession = SessionPayload & { orgId: string; mustChangePassword: boolean };

/**
 * The signed-in user as the account is now, so that deactivating someone or changing
 * their role or name takes effect without waiting for their token to expire.
 */
export async function getCurrentSession(request?: Request): Promise<CurrentSession | null> {
  const token = await getSessionFromRequest(request);
  if (!token) return null;
  const user = await prisma.user.findUnique({
    where: { id: token.sub },
    select: { id: true, email: true, name: true, role: true, isActive: true, orgId: true, mustChangePassword: true },
  });
  // An account without a workspace would match every other such record.
  if (!user?.isActive || !user.orgId) return null;
  const { id, email, name, orgId, mustChangePassword } = user;
  return { sub: id, email, name, orgId, mustChangePassword, role: user.role as UserRole };
}
