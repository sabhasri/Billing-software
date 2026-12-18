import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const JWT_SECRET_KEY = process.env.JWT_SECRET || "billmaster_enterprise_pos_secret_key_2026_x89";
const secretKey = new TextEncoder().encode(JWT_SECRET_KEY);
const COOKIE_NAME = "bm_session";
const REFRESH_COOKIE_NAME = "bm_refresh";

const PUBLIC_PATHS = [
  "/login",
  "/forgot-password",
  "/reset-password",
  "/api/auth/login",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/health/database",
  "/invoice",
  "/api/invoices/public",
];

// API addresses that must work without signing in. Everything else under /api needs a session.
const PUBLIC_API = [
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/2fa/challenge",
  "/api/invoices/public", // customer invoice links, protected by their own token
  "/api/payslips/public", // payslip links, protected by their own token
  "/api/webhooks", // called by WhatsApp
];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // A first line of defence: each address still verifies the session and permissions itself.
  if (pathname.startsWith("/api/")) {
    const open =
      pathname === "/api/health/database" ||
      PUBLIC_API.some((path) => pathname === path || pathname.startsWith(path + "/"));
    if (!open && !req.cookies.get(COOKIE_NAME)?.value && !req.cookies.get(REFRESH_COOKIE_NAME)?.value) {
      return NextResponse.json({ error: "Please sign in" }, { status: 401 });
    }
    return NextResponse.next();
  }

  // 1. Skip static assets, Next.js internals, and public paths
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.includes(".") ||
    PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(path))
  ) {
    return NextResponse.next();
  }

  // 2. Read session & refresh cookies
  const token = req.cookies.get(COOKIE_NAME)?.value;
  const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
  let isAuthenticated = false;

  if (token) {
    try {
      await jwtVerify(token, secretKey);
      isAuthenticated = true;
    } catch (err) {
      isAuthenticated = false;
    }
  }

  // If session token is expired/missing but refresh token exists, allow API & page routes to pass through so getCurrentUser() can rotate refresh token
  if (!isAuthenticated && refreshToken) {
    isAuthenticated = true;
  }

  // 4. Handle unauthenticated users trying to access protected page routes
  if (!isAuthenticated) {
    const loginUrl = new URL("/login", req.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("callbackUrl", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // 5. Handle authenticated users trying to access login page
  if (isAuthenticated && pathname === "/login") {
    return NextResponse.redirect(new URL("/", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
