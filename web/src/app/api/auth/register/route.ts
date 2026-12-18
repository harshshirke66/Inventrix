import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  getSessionFromRequest,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import { hasPermission, USER_ROLES, type UserRole } from "@/lib/rbac";

const registerSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(USER_ROLES).optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = registerSchema.parse(body);
    const email = parsed.email.toLowerCase();

    const userCount = await prisma.user.count();
    const isBootstrap = userCount === 0;

    if (!isBootstrap) {
      const session = await getSessionFromRequest(request);
      if (!session) {
        return apiError("Authentication required to create users", 401);
      }
      if (!hasPermission(session.role, "users:manage")) {
        return apiError("Only administrators can create new users", 403);
      }
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return apiError("An account with this email already exists", 409);
    }

    const passwordHash = await hashPassword(parsed.password);
    const assignedRole = isBootstrap ? "ADMIN" : (parsed.role ?? "WAREHOUSE_OPERATOR");

    const user = await prisma.user.create({
      data: {
        email,
        name: parsed.name,
        passwordHash,
        role: assignedRole,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: isBootstrap ? "AUTH_BOOTSTRAP_ADMIN" : "USER_CREATED",
        entityType: "user",
        entityId: user.id,
        metadata: { role: user.role },
      },
    });

    const response = apiSuccess({ user, isBootstrap }, 201);

    if (isBootstrap) {
      const token = await signSessionToken({
        sub: user.id,
        email: user.email,
        name: user.name,
        role: user.role as UserRole,
      });
      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
