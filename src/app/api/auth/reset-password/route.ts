import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { hashPassword, verifyPassword, validatePasswordPolicy, clearSessionCookies } from "@/lib/auth";
import { createAuditLog } from "@/lib/auditLogger";

const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  email: z.string().email("Valid email address is required"),
  password: z.string().min(8, "Password must be at least 8 characters long"),
  confirmPassword: z.string().min(1, "Confirm password is required"),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");
    const email = searchParams.get("email");

    if (!token || !email) {
      return NextResponse.json({ valid: false, message: "Token and email are required." }, { status: 400 });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
    });

    if (!user) {
      return NextResponse.json({ valid: false, message: "Invalid or expired reset token." }, { status: 400 });
    }

    const resetTokenModel = (prisma as any).passwordResetToken;
    const activeTokens = await resetTokenModel.findMany({
      where: {
        userId: user.id,
        used: false,
        expiresAt: { gt: new Date() },
      },
    });

    let foundValid = false;
    for (const t of activeTokens) {
      const match = await verifyPassword(token, t.tokenHash);
      if (match) {
        foundValid = true;
        break;
      }
    }

    if (!foundValid) {
      return NextResponse.json({ valid: false, message: "Invalid or expired reset token." }, { status: 400 });
    }

    return NextResponse.json({ valid: true, email: user.email });
  } catch (error: any) {
    console.error("GET /api/auth/reset-password error:", error);
    return NextResponse.json({ valid: false, message: "Token validation failed." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = resetPasswordSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: validation.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
    }

    const { token, email, password, confirmPassword } = validation.data;

    // 1. Password confirmation check
    if (password !== confirmPassword) {
      return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
    }

    // 2. Strict Password Policy Enforcement (Min 8 chars, Uppercase, Lowercase, Number, Symbol)
    const policyCheck = validatePasswordPolicy(password);
    if (!policyCheck.valid) {
      return NextResponse.json({ error: policyCheck.message }, { status: 400 });
    }

    // 3. Find User
    const user = await prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
    });

    if (!user) {
      return NextResponse.json({ error: "Invalid or expired reset token." }, { status: 400 });
    }

    // 4. Find valid active token records in database
    const resetTokenModel = (prisma as any).passwordResetToken;
    const activeTokens = await resetTokenModel.findMany({
      where: {
        userId: user.id,
        used: false,
        expiresAt: { gt: new Date() },
      },
    });

    let targetTokenRecord: any = null;
    for (const t of activeTokens) {
      const match = await verifyPassword(token, t.tokenHash);
      if (match) {
        targetTokenRecord = t;
        break;
      }
    }

    if (!targetTokenRecord) {
      return NextResponse.json({ error: "Invalid or expired reset token." }, { status: 400 });
    }

    // 5. Check Password Reuse Prevention (Last 5 Passwords)
    if (await verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ error: "You cannot reuse your current password. Please choose a new password." }, { status: 400 });
    }

    const pastHistories = await (prisma as any).passwordHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    for (const h of pastHistories) {
      const isReused = await verifyPassword(password, h.passwordHash);
      if (isReused) {
        return NextResponse.json({ error: "You cannot reuse any of your last 5 previous passwords. Please choose a new password." }, { status: 400 });
      }
    }

    // 6. Hash new password & update User record in transaction
    const newPasswordHash = await hashPassword(password);

    await prisma.$transaction(async (tx) => {
      // Save current password hash to history
      await (tx as any).passwordHistory.create({
        data: {
          userId: user.id,
          passwordHash: user.passwordHash,
        },
      });

      // Update password
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newPasswordHash },
      });

      // Mark token as used
      await (tx as any).passwordResetToken.update({
        where: { id: targetTokenRecord.id },
        data: { used: true },
      });

      // Invalidate ALL active sessions for user across all devices
      await (tx as any).session.updateMany({
        where: { userId: user.id, isRevoked: false },
        data: { isRevoked: true },
      });

      // Record audit log
      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Password Reset Completed",
        description: `User ${user.name} reset password successfully. All active sessions invalidated.`,
        tx,
      });
    });

    // Clear session cookies for current browser
    await clearSessionCookies();

    return NextResponse.json({
      success: true,
      message: "Password reset successful. All active sessions invalidated. Please sign in with your new password.",
    });
  } catch (error: any) {
    console.error("POST /api/auth/reset-password error:", error);
    return NextResponse.json(
      { error: "Failed to reset password: " + (error?.message || String(error)) },
      { status: 500 }
    );
  }
}
