import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { USER_ROLES } from "@/lib/rbac";

const updateUserSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(USER_ROLES).optional(),
  isActive: z.boolean().optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "users:manage");
    const users = await prisma.user.findMany({
      where: { orgId: session.orgId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });
    return apiSuccess({ users });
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
      where: { id: parsed.userId, orgId: session.orgId },
    });
    if (!member) {
      return apiError("User not found", 404);
    }

    const updated = await prisma.user.update({
      where: { id: parsed.userId },
      data: {
        ...(parsed.role !== undefined ? { role: parsed.role } : {}),
        ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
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

    return apiSuccess({ user: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
