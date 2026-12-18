import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { STAFF_ROLES } from "@/lib/rbac";
import { hashPassword } from "@/lib/password";
import { generateTempPassword } from "@/lib/temp-password";
import { isMailConfigured, sendInvites } from "@/lib/mailer";

// Hashing and emailing a full CSV takes longer than the default allows.
export const maxDuration = 60;

const loginUrl = (request: Request) => new URL("/login", request.url).toString();

// Kept modest: each password takes a moment to hash.
const inviteSchema = z.object({
  users: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(100),
        email: z.string().trim().toLowerCase().email(),
        role: z.enum(STAFF_ROLES),
      })
    )
    .min(1)
    .max(100),
});

const updateUserSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(STAFF_ROLES).optional(),
  isActive: z.boolean().optional(),
  resetPassword: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "users:manage");
    const users = await prisma.user.findMany({
      where: { orgId: session.orgId, role: { not: "VENDOR" } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });
    return apiSuccess({ users });
  } catch (error) {
    return handleApiError(error);
  }
}

/** Adds teammates with temporary passwords. The passwords are only ever shown in this reply. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "users:manage");
    const { users } = inviteSchema.parse(await request.json());

    const created: Array<{ name: string; email: string; role: string; password: string }> = [];
    const skipped: Array<{ email: string; reason: string }> = [];
    for (const { name, email, role } of users) {
      if (await prisma.user.findUnique({ where: { email } })) {
        skipped.push({ email, reason: "Already has an account" });
        continue;
      }
      const password = generateTempPassword();
      const user = await prisma.user.create({
        data: {
          email,
          name,
          role,
          orgId: session.orgId,
          passwordHash: await hashPassword(password),
          mustChangePassword: true,
        },
      });
      await prisma.auditLog.create({
        data: {
          userId: session.sub,
          action: "USER_CREATED",
          entityType: "user",
          entityId: user.id,
          metadata: { role },
        },
      });
      created.push({ name, email, role, password });
    }

    const sent = await sendInvites(created, loginUrl(request));
    return apiSuccess(
      {
        created: created.map((u) => ({ ...u, emailed: sent.has(u.email) })),
        skipped,
        mailConfigured: isMailConfigured(),
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAuth(request, "users:manage");
    const body = await request.json();
    const parsed = updateUserSchema.parse(body);

    // Keeps at least the acting admin able to manage users.
    if (parsed.userId === session.sub && parsed.isActive === false) {
      return apiError("You cannot deactivate your own account", 400);
    }
    if (parsed.userId === session.sub && parsed.role && parsed.role !== session.role) {
      return apiError("You cannot change your own role", 400);
    }

    const member = await prisma.user.findFirst({
      where: { id: parsed.userId, orgId: session.orgId, role: { not: "VENDOR" } },
    });
    if (!member) {
      return apiError("User not found", 404);
    }
    if (parsed.resetPassword && parsed.userId === session.sub) {
      return apiError("Change your own password from your profile", 400);
    }
    const temporaryPassword = parsed.resetPassword ? generateTempPassword() : null;

    const updated = await prisma.user.update({
      where: { id: parsed.userId },
      data: {
        ...(parsed.role !== undefined ? { role: parsed.role } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
        ...(temporaryPassword
          ? { passwordHash: await hashPassword(temporaryPassword), mustChangePassword: true }
          : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "USER_UPDATED",
        entityType: "user",
        entityId: updated.id,
        metadata: { role: updated.role, isActive: updated.isActive },
      },
    });

    const sent = temporaryPassword
      ? await sendInvites(
          [{ name: updated.name, email: updated.email, password: temporaryPassword }],
          loginUrl(request),
          { reset: true }
        )
      : new Set<string>();

    return apiSuccess({
      user: updated,
      temporaryPassword,
      emailed: sent.has(updated.email),
      mailConfigured: isMailConfigured(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
