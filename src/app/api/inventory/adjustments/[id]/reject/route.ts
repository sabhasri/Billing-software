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

    const adj = await prisma.inventoryAdjustment.findUnique({ where: { id } });
    if (!adj) {
      return NextResponse.json({ error: "Adjustment record not found" }, { status: 404 });
    }

    if (adj.status === "Approved" || adj.status === "Rejected" || adj.status === "Cancelled") {
      return NextResponse.json({ error: `Cannot reject adjustment #${adj.adjustmentNo}. Current status: ${adj.status}` }, { status: 400 });
    }

    const rejectedAdj = await prisma.$transaction(async (tx) => {
      const updated = await tx.inventoryAdjustment.update({
        where: { id },
        data: {
          status: "Rejected",
          approvedById: user.id,
          approvedByName: user.name,
          approvedAt: new Date(),
          remarks: `Rejected: ${rejectionReason}`,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Adjustment Rejected",
        description: `Rejected adjustment #${adj.adjustmentNo} (Reason: ${rejectionReason})`,
        referenceId: adj.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Adjustment #${adj.adjustmentNo} rejected.`,
      adjustment: rejectedAdj,
    });
  } catch (error: any) {
    console.error("POST /api/inventory/adjustments/:id/reject error:", error);
    return NextResponse.json({ error: "Failed to reject adjustment" }, { status: 500 });
  }
}
