import { z } from "zod";
import { prisma } from "@/lib/db";
import { getCurrentSession } from "@/lib/session";
import { hashPassword, verifyPassword } from "@/lib/password";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { getRolePermissions } from "@/lib/rbac";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  currentPassword: z.string().min(6).optional(),
  newPassword: z.string().min(8).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await getCurrentSession(request);
    if (!session) {
      return apiError("Not authenticated", 401);
    }
    return apiSuccess({
      user: {
        id: session.sub,
        email: session.email,
        name: session.name,
        role: session.role,
        mustChangePassword: session.mustChangePassword,
        permissions: getRolePermissions(session.role),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAuth(request, undefined, { allowTemporaryPassword: true });
    const body = await request.json();
    const parsed = updateProfileSchema.parse(body);

    const user = await prisma.user.findUnique({ where: { id: session.sub } });
    if (!user) {
      return apiError("User not found", 404);
    }

    let passwordHash: string | undefined;
    if (parsed.newPassword) {
      // Someone on a temporary password has only just signed in with it.
      if (user.mustChangePassword) {
        if (await verifyPassword(parsed.newPassword, user.passwordHash)) {
          return apiError("Choose a password different from the temporary one", 400);
        }
      } else {
        if (!parsed.currentPassword) {
          return apiError("Current password is required to set a new password", 400);
        }
        const valid = await verifyPassword(parsed.currentPassword, user.passwordHash);
        if (!valid) {
          return apiError("Current password is incorrect", 401);
        }
      }
      passwordHash = await hashPassword(parsed.newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: session.sub },
      data: {
        ...(parsed.name ? { name: parsed.name } : {}),
        ...(passwordHash ? { passwordHash, mustChangePassword: false } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: passwordHash ? "PROFILE_PASSWORD_CHANGED" : "PROFILE_UPDATED",
        entityType: "user",
        entityId: session.sub,
      },
    });

    return apiSuccess({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
