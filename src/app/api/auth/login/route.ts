import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import {
  verifyPassword,
  hashPassword,
  signSessionToken,
  setSessionCookies,
  generateRefreshToken,
} from "@/lib/auth";
import { parseUserAgent } from "@/lib/userAgent";
import { createAuditLog } from "@/lib/auditLogger";

const loginSchema = z.object({
  email: z.string().email("Invalid email format"),
  password: z.string().min(1, "Password is required"),
  rememberMe: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = loginSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const { email, password, rememberMe } = validation.data;

    // 1. Find user in database by email
    const user = await prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      include: {
        role: {
          include: {
            permissions: true,
          },
        },
        store: true,
      },
    });

    const userAgent = req.headers.get("user-agent") || "";
    const { device, browser, os } = parseUserAgent(userAgent);
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "127.0.0.1";

    const location = ipAddress.startsWith("127.") || ipAddress === "::1" || ipAddress === "localhost"
      ? "Localhost / Internal"
      : "Delhi, India";

    if (!user) {
      await (prisma as any).loginActivity.create({
        data: {
          emailAttempt: email.trim().toLowerCase(),
          status: "Failed",
          reason: "Invalid Email",
          ipAddress,
          device,
          browser,
          os,
          location,
        },
      });
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    // 1b. Check Account Lockout (15 mins for 5 failed attempts)
    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      const remainingMins = Math.ceil((user.lockoutUntil.getTime() - Date.now()) / (1000 * 60));
      return NextResponse.json(
        { error: `Account locked due to 5 consecutive failed login attempts. Please try again in ${remainingMins} minute(s) or reset your password.` },
        { status: 423 }
      );
    }

    if (user.status !== "Active") {
      await (prisma as any).loginActivity.create({
        data: {
          userId: user.id,
          userName: user.name,
          emailAttempt: user.email,
          status: "Failed",
          reason: "Account Disabled",
          ipAddress,
          device,
          browser,
          os,
          location,
        },
      });
      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Failed Login",
        description: `Failed login attempt for ${user.email}: User account is inactive`,
      });
      return NextResponse.json({ error: "Your account is inactive. Please contact system admin." }, { status: 403 });
    }

    // 2. Verify Password
    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      const newFailedCount = (user.failedLoginAttempts || 0) + 1;
      let lockoutUntil: Date | null = null;
      let reasonMsg = "Invalid Password";

      if (newFailedCount >= 5) {
        lockoutUntil = new Date(Date.now() + 15 * 60 * 1000); // Lock for 15 minutes
        reasonMsg = "Account Locked (5 Failed Attempts)";
      }

      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: newFailedCount,
          ...(lockoutUntil && { lockoutUntil }),
        },
      });

      await (prisma as any).loginActivity.create({
        data: {
          userId: user.id,
          userName: user.name,
          emailAttempt: user.email,
          status: "Failed",
          reason: reasonMsg,
          ipAddress,
          device,
          browser,
          os,
          location,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Failed Login",
        description: `Failed login attempt for ${user.email}: ${reasonMsg} (Attempt ${newFailedCount}/5)`,
      });

      if (newFailedCount >= 5) {
        return NextResponse.json(
          { error: "Account locked due to 5 consecutive failed login attempts. Please try again in 15 minutes or reset your password." },
          { status: 423 }
        );
      }

      return NextResponse.json({ error: `Invalid email or password. (${5 - newFailedCount} attempt(s) remaining)` }, { status: 401 });
    }

    // Reset failed login count on successful password verification
    if (user.failedLoginAttempts > 0 || user.lockoutUntil) {
      await prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockoutUntil: null },
      });
    }

    // 2b. Check if 2FA is required for this user
    if (user.twoFactorEnabled && user.twoFactorSecret) {
      const tempToken = await signSessionToken(
        {
          userId: user.id,
          isTwoFactorPending: true,
          rememberMe,
        },
        false
      );

      return NextResponse.json({
        require2FA: true,
        tempToken,
        message: "Two-Factor Authentication required. Please enter your 6-digit 2FA code.",
      });
    }

    // 3. Auto-hash legacy plain-text password if needed
    if (!user.passwordHash.startsWith("$2a$") && !user.passwordHash.startsWith("$2b$")) {
      const newHash = await hashPassword(password);
      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });
    }

    // 5. Generate Refresh Token & Hash it for Remember Me
    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = await hashPassword(rawRefreshToken);

    // 6. Calculate Expiry Date (30 Days for Remember Me, 24 Hours default)
    const sessionDurationMs = rememberMe
      ? 30 * 24 * 60 * 60 * 1000
      : 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + sessionDurationMs);

    // 7. Create Session Record in PostgreSQL
    const sessionRecord = await prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        device,
        browser,
        os,
        ipAddress,
        location,
        rememberMe,
        expiresAt,
      },
    });

    // 7b. Record Successful Login Activity
    await (prisma as any).loginActivity.create({
      data: {
        userId: user.id,
        userName: user.name,
        emailAttempt: user.email,
        status: "Success",
        reason: "Successful Authentication",
        ipAddress,
        device,
        browser,
        os,
        location,
        sessionId: sessionRecord.id,
      },
    });

    // 8. Sign JWT Session Token (Contains ONLY userId, roleId, sessionId)
    const sessionToken = await signSessionToken(
      {
        userId: user.id,
        roleId: user.roleId,
        sessionId: sessionRecord.id,
      },
      rememberMe
    );

    // 9. Construct Response object
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role.name,
        status: user.status,
      },
      message: "Login successful",
    });

    // 10. Save JWT & Refresh Token in HTTP-only cookies on the response object
    await setSessionCookies(sessionToken, rememberMe ? rawRefreshToken : null, rememberMe, response);

    // 11. Update User lastLogin
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLogin: new Date() },
    });

    // 12. Record Persistent Audit Log
    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "User Login",
      description: `User ${user.name} (${user.email}) logged in successfully from ${device} (${browser}, IP: ${ipAddress})`,
    });

    return response;
  } catch (error: any) {
    console.error("Login API error detailed:", error?.message, error?.stack || error);
    return NextResponse.json(
      { error: "An unexpected server error occurred: " + (error?.message || String(error)) },
      { status: 500 }
    );
  }
}
