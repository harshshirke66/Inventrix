import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/auth";

const PUBLIC_PATHS = [
  "/welcome",
  "/login",
  "/register",
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/bootstrap-status",
  "/api/health",
  // The map the phone app embeds: an empty shell until the app passes it data.
  "/embed/map",
  // The voice call screen, likewise empty until the app hands it a one-time token.
  "/embed/call",
];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    // Branding shows on the sign-in pages, before there is a session.
    pathname === "/logo.png" ||
    pathname === "/icon.png" ||
    PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  ) {
    return NextResponse.next();
  }

  // API routes handle their own Bearer + cookie auth via requireAuth()
  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  // Visitors who are not signed in get the landing page at the root address.
  if (pathname === "/" && !(token && (await verifySessionToken(token)))) {
    return NextResponse.rewrite(new URL("/welcome", request.url));
  }

  if (!token) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const session = await verifySessionToken(token);
  if (!session) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
