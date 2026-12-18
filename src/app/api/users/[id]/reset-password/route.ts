import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { hashPassword } from "@/lib/auth";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const resetPasswordSchema = z.object({
  newPassword: z.string().min(8, "New password must be at least 8 characters long"),
  confirmPassword: z.string().optional().nullable(),
}).refine(data => {
  if (data.confirmPassword && data.newPassword !== data.confirmPassword) {
    return false;
  }
  return true;
}, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    if (currentUser.role.name !== "Admin" && currentUser.role.name !== "Manager") {
      return NextResponse.json({ error: "Unauthorized. Admin privileges required." }, { status: 403 });
    }

    const { id: targetUserId } = await params;
    const body = await req.json();
    const validation = resetPasswordSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrorMessage = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json({ error: firstErrorMessage }, { status: 400 });
    }

    const { newPassword } = validation.data;

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "Target employee user not found" }, { status: 404 });
    }

    const newHash = await hashPassword(newPassword);
    await prisma.user.update({
      where: { id: targetUserId },
      data: { passwordHash: newHash },
    });

    await createAuditLog({
      userId: currentUser.id,
      module: "Users",
      action: "Password Reset",
      description: `Administrator "${currentUser.name}" reset password for employee "${targetUser.name}" (${targetUser.email})`,
      referenceId: targetUser.id,
    });

    return NextResponse.json({ success: true, message: `Password reset successfully for ${targetUser.name}` });
  } catch (error: any) {
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "Failed to reset employee password" }, { status: 500 });
  }
}
