import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.approve");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const rejectionReason = body.remarks || body.reason || "Rejected by manager";

    const t = await prisma.stockTransfer.findUnique({ where: { id } });
    if (!t) {
      return NextResponse.json({ error: "Stock transfer record not found" }, { status: 404 });
    }

    if (t.status === "Completed" || t.status === "In Transit" || t.status === "Rejected" || t.status === "Cancelled") {
      return NextResponse.json({ error: `Cannot reject transfer #${t.transferNo}. Current status: ${t.status}` }, { status: 400 });
    }

    const rejectedTransfer = await prisma.$transaction(async (tx) => {
      const updated = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: "Rejected",
          approvedById: user.id,
          approvedByName: user.name,
          remarks: `Rejected: ${rejectionReason}`,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Rejected",
        description: `Rejected stock transfer #${t.transferNo} (Reason: ${rejectionReason})`,
        referenceId: t.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Stock Transfer #${t.transferNo} rejected.`,
      transfer: rejectedTransfer,
    });
  } catch (error: any) {
    console.error("POST /api/transfers/:id/reject error:", error);
    return NextResponse.json({ error: "Failed to reject stock transfer" }, { status: 500 });
  }
}
