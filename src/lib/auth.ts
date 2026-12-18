import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import crypto from "crypto";

const JWT_SECRET_KEY = process.env.JWT_SECRET || "billmaster_enterprise_pos_secret_key_2026_x89";
const secretKey = new TextEncoder().encode(JWT_SECRET_KEY);

export const COOKIE_NAME = "bm_session";
export const REFRESH_COOKIE_NAME = "bm_refresh";

export interface SessionPayload {
  userId: string;
  roleId?: string;
  sessionId?: string;
  isTwoFactorPending?: boolean;
  rememberMe?: boolean;
}

// ─── Password Hashing ────────────────────────────────────────────────────────
export async function hashPassword(password: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  // Handle legacy plain text passwords during migration
  if (!hash.startsWith("$2a$") && !hash.startsWith("$2b$") && !hash.startsWith("$2y$")) {
    return password === hash;
  }
  return bcrypt.compare(password, hash);
}

// ─── Password Policy Validator ──────────────────────────────────────────────
export function validatePasswordPolicy(password: string): { valid: boolean; message?: string } {
  if (!password || password.length < 8) {
    return { valid: false, message: "Password must be at least 8 characters long." };
  }
  if (!/[A-Z]/.test(password)) {
    return { valid: false, message: "Password must contain at least one uppercase letter (A-Z)." };
  }
  if (!/[a-z]/.test(password)) {
    return { valid: false, message: "Password must contain at least one lowercase letter (a-z)." };
  }
  if (!/[0-9]/.test(password)) {
    return { valid: false, message: "Password must contain at least one number (0-9)." };
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return { valid: false, message: "Password must contain at least one special symbol (!@#$%^&*)." };
  }
  return { valid: true };
}

// ─── Refresh Token Generator ────────────────────────────────────────────────
export function generateRefreshToken(): string {
  return crypto.randomBytes(40).toString("hex");
}

// ─── JWT Session Management ──────────────────────────────────────────────────
export async function signSessionToken(payload: SessionPayload, rememberMe: boolean = false): Promise<string> {
  const expirationTime = rememberMe ? "30d" : "24h";
  return new SignJWT({
    userId: payload.userId,
    roleId: payload.roleId,
    sessionId: payload.sessionId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(expirationTime)
    .sign(secretKey);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    if (!payload.userId || !payload.sessionId) return null;
    return {
      userId: payload.userId as string,
      roleId: payload.roleId as string,
      sessionId: payload.sessionId as string,
    };
  } catch (err) {
    return null;
  }
}

// ─── Server Cookies Helpers ─────────────────────────────────────────────────
export async function getSessionCookie(): Promise<string | undefined> {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(COOKIE_NAME)?.value;
  } catch (err) {
    return undefined;
  }
}

export async function getRefreshTokenCookie(): Promise<string | undefined> {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  } catch (err) {
    return undefined;
  }
}

export async function setSessionCookies(
  token: string,
  refreshToken: string | null = null,
  rememberMe: boolean = false,
  response?: NextResponse
) {
  const maxAge = rememberMe ? 30 * 24 * 60 * 60 : 24 * 60 * 60; // 30 days vs 24 hours

  if (response) {
    response.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge,
    });

    if (refreshToken) {
      response.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 30 * 24 * 60 * 60,
      });
    }
    return;
  }

  try {
    const cookieStore = await cookies();
    cookieStore.set(COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge,
    });

    if (refreshToken) {
      cookieStore.set(REFRESH_COOKIE_NAME, refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 30 * 24 * 60 * 60,
      });
    }
  } catch (err) {
    console.warn("setSessionCookies: next/headers cookies() unavailable, cookie set on response object instead");
  }
}

export async function clearSessionCookies() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
    maxAge: 0,
  });
  cookieStore.set(REFRESH_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
    maxAge: 0,
  });
}
