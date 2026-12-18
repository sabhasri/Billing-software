import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import crypto from "crypto";
import { hashPassword } from "@/lib/auth";
import { sendPasswordResetEmail } from "@/lib/mail";
import { createAuditLog } from "@/lib/auditLogger";

const forgotPasswordSchema = z.object({
  email: z.string().email("Invalid email format"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = forgotPasswordSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Invalid email address" },
        { status: 400 }
      );
    }

    const { email } = validation.data;
    const cleanEmail = email.trim().toLowerCase();

    // Standard generic message to prevent email enumeration for unknown addresses
    const genericResponse = {
      success: true,
      message: "If an eligible account exists with this email, a password reset link has been sent.",
    };

    // Find user by email, including role — self-service reset is Admin-only
    const user = await prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: "insensitive" } },
      include: { role: true },
    });

    if (!user) {
      // Return generic success to avoid exposing whether email exists
      return NextResponse.json(genericResponse);
    }

    // Self-service password reset is restricted to Admin accounts. Managers/Cashiers
    // must have their password reset by a store Administrator (Settings -> Users).
    // No token is generated and no email is sent for non-admin accounts.
    if (user.role?.name !== "Admin") {
      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Password Reset Blocked",
        description: `Self-service password reset denied for ${user.email} — role "${user.role?.name || "Unknown"}" is not Admin. Contact a store administrator instead.`,
      });

      return NextResponse.json({
        success: true,
        restricted: true,
        message: "Password self-reset is limited to Administrator accounts for security. Please contact your store administrator to reset your password.",
      });
    }

    // Generate secure 32-byte hex token
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = await hashPassword(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes TTL

    const resetTokenModel = (prisma as any).passwordResetToken;
    await resetTokenModel.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        used: false,
      },
    });

    // Record audit log
    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "Password Reset Request",
      description: `Password reset requested for ${user.email} (token expires in 15 mins)`,
    });

    const origin = req.headers.get("origin") || req.nextUrl.origin || process.env.APP_URL || "http://localhost:3000";
    const resetUrl = `${origin}/reset-password?token=${rawToken}&email=${encodeURIComponent(user.email)}`;

    console.log(`[AUTH SYSTEM] Password Reset Link for ${user.email}: ${resetUrl}`);

    // Send Password Reset Email via Nodemailer SMTP Service
    try {
      await sendPasswordResetEmail({
        userName: user.name,
        email: user.email,
        resetUrl,
      });

      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Password Reset Email Sent",
        description: `Password reset email successfully dispatched to ${user.email} via SMTP`,
      });
    } catch (emailErr: any) {
      console.error(`[SMTP ERROR] Could not dispatch reset email to ${user.email}:`, emailErr?.message || emailErr);
      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Password Reset Email Failed",
        description: `Failed to send password reset email to ${user.email}: ${emailErr?.message || "SMTP error"}`,
      });
    }

    return NextResponse.json({
      ...genericResponse,
      resetLink: process.env.NODE_ENV !== "production" ? resetUrl : undefined,
    });
  } catch (error: any) {
    console.error("POST /api/auth/forgot-password error:", error);
    return NextResponse.json({
      success: true,
      message: "If an account exists with this email, a password reset link has been sent.",
    });
  }
}
