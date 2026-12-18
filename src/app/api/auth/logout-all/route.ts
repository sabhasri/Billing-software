import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookies } from "@/lib/auth";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    // Revoke all active sessions for current user in database
    await prisma.session.updateMany({
      where: { userId: currentUser.id, isRevoked: false },
      data: { isRevoked: true },
    });

    // Stamp logout time on all active LoginActivity entries for user
    await (prisma as any).loginActivity.updateMany({
      where: { userId: currentUser.id, logoutTime: null },
      data: { logoutTime: new Date() },
    });

    await createAuditLog({
      userId: currentUser.id,
      module: "Auth",
      action: "Logout All Devices",
      description: `User ${currentUser.name} revoked all active sessions across all devices`,
    });

    await clearSessionCookies();

    return NextResponse.json({
      success: true,
      message: "Logged out from all devices successfully",
    });
  } catch (error: any) {
    console.error("Logout All Devices API error:", error);
    await clearSessionCookies();
    return NextResponse.json({ success: true, message: "Logged out from all devices" });
  }
}
