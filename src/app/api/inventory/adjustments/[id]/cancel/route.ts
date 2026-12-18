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
    const denied = await requirePermission("inventory.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const adj = await prisma.inventoryAdjustment.findUnique({ where: { id } });
    if (!adj) {
      return NextResponse.json({ error: "Adjustment record not found" }, { status: 404 });
    }

    if (adj.status === "Approved") {
      return NextResponse.json({ error: `Cannot cancel approved adjustment #${adj.adjustmentNo}.` }, { status: 400 });
    }

    const cancelledAdj = await prisma.$transaction(async (tx) => {
      const updated = await tx.inventoryAdjustment.update({
        where: { id },
        data: { status: "Cancelled" },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Adjustment Cancelled",
        description: `Cancelled adjustment #${adj.adjustmentNo}`,
        referenceId: adj.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Adjustment #${adj.adjustmentNo} cancelled.`,
      adjustment: cancelledAdj,
    });
  } catch (error: any) {
    console.error("POST /api/inventory/adjustments/:id/cancel error:", error);
    return NextResponse.json({ error: "Failed to cancel adjustment" }, { status: 500 });
  }
}
