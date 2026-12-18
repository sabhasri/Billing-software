import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { verifyPassword } from "@/lib/auth";
import { verifyTOTP } from "@/lib/totp";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { password, token } = await req.json();

    if (!password || !token) {
      return NextResponse.json({ error: "Password and 6-digit 2FA code are required to disable 2FA." }, { status: 400 });
    }

    const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser || !dbUser.twoFactorSecret) {
      return NextResponse.json({ error: "2FA is not enabled on this account." }, { status: 400 });
    }

    // Verify current password
    const isPasswordValid = await verifyPassword(password, dbUser.passwordHash);
    if (!isPasswordValid) {
      return NextResponse.json({ error: "Incorrect password." }, { status: 400 });
    }

    // Verify 2FA token
    const isTotpValid = verifyTOTP(token, dbUser.twoFactorSecret);
    if (!isTotpValid) {
      return NextResponse.json({ error: "Invalid 6-digit 2FA code." }, { status: 400 });
    }

    // Disable 2FA
    await prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorEnabled: false,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "2FA Disabled",
      description: `User ${user.name} (${user.email}) disabled Two-Factor Authentication`,
    });

    return NextResponse.json({
      success: true,
      message: "Two-Factor Authentication has been disabled.",
    });
  } catch (error: any) {
    console.error("2FA Disable API Error:", error);
    return NextResponse.json({ error: "Failed to disable 2FA" }, { status: 500 });
  }
}
