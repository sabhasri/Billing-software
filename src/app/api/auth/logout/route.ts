import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookies, getSessionCookie, verifySessionToken } from "@/lib/auth";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    const token = await getSessionCookie();

    if (token) {
      const payload = await verifySessionToken(token);
      if (payload?.sessionId) {
        // Mark database session as revoked
        await prisma.session.updateMany({
          where: { id: payload.sessionId },
          data: { isRevoked: true },
        });

        // Stamp logout time on corresponding LoginActivity
        await (prisma as any).loginActivity.updateMany({
          where: { sessionId: payload.sessionId, logoutTime: null },
          data: { logoutTime: new Date() },
        });
      }
    }

    if (currentUser) {
      await createAuditLog({
        userId: currentUser.id,
        module: "Auth",
        action: "User Logout",
        description: `User ${currentUser.name} logged out from single device`,
      });
    }

    await clearSessionCookies();

    return NextResponse.json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error: any) {
    console.error("Logout API error:", error);
    await clearSessionCookies();
    return NextResponse.json({ success: true, message: "Logged out" });
  }
}
