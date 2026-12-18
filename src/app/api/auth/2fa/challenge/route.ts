import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  verifyPassword,
  hashPassword,
  signSessionToken,
  setSessionCookies,
  generateRefreshToken,
  verifySessionToken,
} from "@/lib/auth";
import { parseUserAgent } from "@/lib/userAgent";
import { verifyTOTP } from "@/lib/totp";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const { tempToken, code } = await req.json();

    if (!tempToken || !code) {
      return NextResponse.json({ error: "Temporary token and 2FA code are required." }, { status: 400 });
    }

    const payload = await verifySessionToken(tempToken);
    if (!payload?.userId || !payload?.isTwoFactorPending) {
      return NextResponse.json({ error: "2FA session expired or invalid. Please login again." }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      include: { role: true },
    });

    if (!user || user.status !== "Active" || !user.twoFactorEnabled || !user.twoFactorSecret) {
      return NextResponse.json({ error: "2FA is not active for this account." }, { status: 400 });
    }

    const cleanedCode = code.trim();
    let isCodeValid = false;
    let isBackupCodeUsed = false;

    // 1. Try 6-digit TOTP Verification
    if (/^\d{6}$/.test(cleanedCode)) {
      isCodeValid = verifyTOTP(cleanedCode, user.twoFactorSecret);
    }

    // 2. Try 8-character Recovery Backup Code Verification if TOTP failed
    if (!isCodeValid && user.twoFactorBackupCodes) {
      const hashedBackupCodes = user.twoFactorBackupCodes.split(",").filter(Boolean);
      for (let i = 0; i < hashedBackupCodes.length; i++) {
        const match = await verifyPassword(cleanedCode, hashedBackupCodes[i]);
        if (match) {
          isCodeValid = true;
          isBackupCodeUsed = true;
          // Remove used backup code from DB
          hashedBackupCodes.splice(i, 1);
          await prisma.user.update({
            where: { id: user.id },
            data: { twoFactorBackupCodes: hashedBackupCodes.join(",") },
          });
          break;
        }
      }
    }

    if (!isCodeValid) {
      await (prisma as any).loginActivity.create({
        data: {
          userId: user.id,
          userName: user.name,
          emailAttempt: user.email,
          status: "Failed",
          reason: "Invalid 2FA Code",
        },
      });
      return NextResponse.json({ error: "Invalid 2FA code or backup code. Please try again." }, { status: 401 });
    }

    // 3. Client & Session Details
    const userAgent = req.headers.get("user-agent") || "";
    const { device, browser, os } = parseUserAgent(userAgent);
    const ipAddress =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "127.0.0.1";

    const rememberMe = !!payload.rememberMe;
    const sessionDurationMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + sessionDurationMs);

    const rawRefreshToken = generateRefreshToken();
    const refreshTokenHash = await hashPassword(rawRefreshToken);

    const sessionRecord = await prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        device,
        browser,
        os,
        ipAddress,
        rememberMe,
        expiresAt,
      },
    });

    // Sign full authenticated JWT session token
    const sessionToken = await signSessionToken(
      {
        userId: user.id,
        roleId: user.roleId,
        sessionId: sessionRecord.id,
      },
      rememberMe
    );

    const response = NextResponse.json({
      success: true,
      message: "2FA authentication successful",
      redirectUrl: "/",
    });

    await setSessionCookies(sessionToken, rememberMe ? rawRefreshToken : null, rememberMe, response);

    // Record Success Login Activity
    await (prisma as any).loginActivity.create({
      data: {
        userId: user.id,
        userName: user.name,
        emailAttempt: user.email,
        status: "Success",
        reason: isBackupCodeUsed ? "2FA Backup Code Used" : "2FA Challenge Passed",
        ipAddress,
        device,
        browser,
        os,
        sessionId: sessionRecord.id,
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "2FA Verified",
      description: `User ${user.name} passed 2FA challenge (${isBackupCodeUsed ? "Backup Code" : "Authenticator App"})`,
    });

    return response;
  } catch (error: any) {
    console.error("2FA Challenge API Error:", error);
    return NextResponse.json({ error: "Authentication failed" }, { status: 500 });
  }
}
