import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { id } = await params;
    const sessionModel = (prisma as any).session;
    const session = await sessionModel.findUnique({
      where: { id },
    });

    if (!session || session.userId !== user.id) {
      return NextResponse.json({ error: "Session not found or access denied" }, { status: 404 });
    }

    await sessionModel.update({
      where: { id },
      data: { isRevoked: true },
    });

    await createAuditLog({
      userId: user.id,
      module: "Auth",
      action: "Revoke Session",
      description: `Revoked session ${id} (${session.device} - ${session.browser})`,
    });

    return NextResponse.json({ message: "Session revoked successfully" });
  } catch (error: any) {
    console.error("DELETE session by ID error:", error);
    return NextResponse.json({ error: "Failed to revoke session" }, { status: 500 });
  }
}
