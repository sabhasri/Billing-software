import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { verifyPassword, hashPassword } from "@/lib/auth";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "New password must be at least 6 characters"),
});

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const body = await req.json();
    const validation = changePasswordSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0]?.message }, { status: 400 });
    }

    const { currentPassword, newPassword } = validation.data;

    const user = await prisma.user.findUnique({
      where: { id: currentUser.id },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const isValid = await verifyPassword(currentPassword, user.passwordHash);
    if (!isValid) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 });
    }

    // Check Password Reuse Prevention (Last 5 Passwords)
    if (await verifyPassword(newPassword, user.passwordHash)) {
      return NextResponse.json({ error: "You cannot reuse your current password. Please choose a new password." }, { status: 400 });
    }

    const pastHistories = await (prisma as any).passwordHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 5,
    });

    for (const h of pastHistories) {
      const isReused = await verifyPassword(newPassword, h.passwordHash);
      if (isReused) {
        return NextResponse.json({ error: "You cannot reuse any of your last 5 previous passwords. Please choose a new password." }, { status: 400 });
      }
    }

    const newHash = await hashPassword(newPassword);

    // Save previous password to history and update user password
    await (prisma as any).passwordHistory.create({
      data: {
        userId: user.id,
        passwordHash: user.passwordHash,
      },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash },
    });

    await createAuditLog({
      userId: currentUser.id,
      module: "Auth",
      action: "Password Change",
      description: `User ${currentUser.name} successfully updated their password`,
    });

    return NextResponse.json({ success: true, message: "Password updated successfully" });
  } catch (error: any) {
    console.error("Change password error:", error);
    return NextResponse.json({ error: "Failed to change password" }, { status: 500 });
  }
}
