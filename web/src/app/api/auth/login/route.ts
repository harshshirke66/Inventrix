import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-response";
import type { UserRole } from "@/lib/rbac";

/** Wrong passwords an account may get before it has to wait. */
const MAX_FAILURES = 10;
const WINDOW_MS = 15 * 60 * 1000;

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.parse(body);
    const email = parsed.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.isActive) {
      return apiError("Invalid email or password", 401);
    }

    const failure = { userId: user.id, action: "AUTH_LOGIN_FAILED" };
    const failures = await prisma.auditLog.count({
      where: { ...failure, createdAt: { gte: new Date(Date.now() - WINDOW_MS) } },
    });
    if (failures >= MAX_FAILURES) {
      return apiError("Too many wrong passwords. Try again in 15 minutes.", 429);
    }

    const valid = await verifyPassword(parsed.password, user.passwordHash);
    if (!valid) {
      await prisma.auditLog.create({
        data: { ...failure, entityType: "user", entityId: user.id },
      });
      return apiError("Invalid email or password", 401);
    }

    const token = await signSessionToken({
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role as UserRole,
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "AUTH_LOGIN",
        entityType: "user",
        entityId: user.id,
      },
    });

    const response = apiSuccess({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
