import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { verifyTOTP } from "@/lib/totp";
import { hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { secret, token, backupCodes } = await req.json();

    if (!secret || !token) {
      return NextResponse.json({ error: "Secret and 6-digit code are required." }, { status: 400 });
    }

    const isValid = verifyTOTP(token, secret);
    if (!isValid) {
      return NextResponse.json({ error: "Invalid 6-digit verification code. Please check your Authenticator app and try again." }, { status: 400 });
    }

    // Hash backup codes for secure DB storage
    let hashedBackupCodesString = "";
    if (Array.isArray(backupCodes) && backupCodes.length > 0) {
      const hashedList = await Promise.all(backupCodes.map((code: string) => hashPassword(code)));
      hashedBackupCodesString = hashedList.join(",");
    }

    // Save 2FA settings on user
    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: true,
        twoFactorSecret: secret,
        twoFactorBackupCodes: hashedBackupCodesString,
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "2FA Enabled",
      description: `User ${user.name} (${user.email}) successfully enabled Two-Factor Authentication (Authenticator App)`,
    });

    return NextResponse.json({
      success: true,
      message: "Two-Factor Authentication has been enabled for your account.",
    });
  } catch (error: any) {
    console.error("2FA Verify API Error:", error);
    return NextResponse.json({ error: "Failed to verify 2FA code" }, { status: 500 });
  }
}
