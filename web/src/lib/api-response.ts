import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSessionFromRequest, type SessionPayload } from "@/lib/auth";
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
  console.error("[API Error]", error);
  return apiError("Internal server error", 500);
}

export async function requireAuth(
  request: Request,
  permission?: Permission
): Promise<SessionPayload> {
  const session = await getSessionFromRequest(request);
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  if (permission && !hasPermission(session.role, permission)) {
    throw new Error("FORBIDDEN");
  }
  return session;
}
