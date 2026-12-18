import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCurrentSession, type CurrentSession } from "@/lib/session";
import { hasPermission, type Permission } from "@/lib/rbac";

export function apiSuccess<T>(data: T, status = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function apiError(message: string, status = 400, details?: unknown): NextResponse {
  return NextResponse.json(
    { ok: false, error: { message, ...(details !== undefined ? { details } : {}) } },
    { status }
  );
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return apiError("Validation failed", 422, error.flatten().fieldErrors);
  }
  if (error instanceof Error && error.message === "UNAUTHORIZED") {
    return apiError("Authentication required", 401);
  }
  if (error instanceof Error && error.message === "FORBIDDEN") {
    return apiError("Insufficient permissions", 403);
  }
  if (error instanceof Error && error.message === "PASSWORD_CHANGE_REQUIRED") {
    return apiError("Set a new password first", 403);
  }
  console.error("[API Error]", error);
  return apiError("Internal server error", 500);
}

export async function requireAuth(
  request: Request,
  permission?: Permission,
  options: { allowTemporaryPassword?: boolean } = {}
): Promise<CurrentSession> {
  const session = await getCurrentSession(request);
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  // A handed-out password only gets as far as choosing a new one.
  if (session.mustChangePassword && !options.allowTemporaryPassword) {
    throw new Error("PASSWORD_CHANGE_REQUIRED");
  }
  if (permission && !hasPermission(session.role, permission)) {
    throw new Error("FORBIDDEN");
  }
  return session;
}
