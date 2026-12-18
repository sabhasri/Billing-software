import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const sessionModel = (prisma as any).session;
    // Retrieve active sessions for user
    const dbSessions = await sessionModel.findMany({
      where: {
        userId: user.id,
        isRevoked: false,
        expiresAt: { gt: new Date() },
      },
      orderBy: { updatedAt: "desc" },
    });

    const formattedSessions = dbSessions.map((s: any) => ({
      id: s.id,
      device: s.device,
      browser: s.browser,
      ipAddress: s.ipAddress || "127.0.0.1",
      rememberMe: s.rememberMe,
      loginTime: s.createdAt,
      lastActivity: s.updatedAt,
      expiresAt: s.expiresAt,
      isCurrentSession: s.id === user.sessionId,
    }));

    return NextResponse.json(formattedSessions);
  } catch (error: any) {
    console.error("GET /api/auth/sessions error:", error);
    return NextResponse.json({ error: "Failed to fetch active sessions" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const revokeOthers = searchParams.get("otherOnly") === "true";

    const sessionModel = (prisma as any).session;
    if (revokeOthers) {
      // Revoke all active sessions EXCEPT current session
      await sessionModel.updateMany({
        where: {
          userId: user.id,
          id: { not: user.sessionId },
          isRevoked: false,
        },
        data: { isRevoked: true },
      });

      await createAuditLog({
        userId: user.id,
        module: "Auth",
        action: "Revoke Other Sessions",
        description: `User ${user.name} revoked all other active device sessions`,
      });

      return NextResponse.json({ message: "All other sessions revoked successfully" });
    }

    // Revoke ALL sessions
    await sessionModel.updateMany({
      where: { userId: user.id, isRevoked: false },
      data: { isRevoked: true },
    });

    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "Revoke All Sessions",
      description: `User ${user.name} revoked all device sessions`,
    });

    return NextResponse.json({ message: "All sessions revoked successfully" });
  } catch (error: any) {
    console.error("DELETE /api/auth/sessions error:", error);
    return NextResponse.json({ error: "Failed to revoke sessions" }, { status: 500 });
  }
}
