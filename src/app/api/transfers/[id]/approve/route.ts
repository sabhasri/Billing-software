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
    const t = await prisma.stockTransfer.findUnique({
      where: { id },
      include: { items: true, sourceWarehouse: true, destinationWarehouse: true },
    });

    if (!t) {
      return NextResponse.json({ error: "Stock transfer record not found" }, { status: 404 });
    }

    if (t.status === "Approved" || t.status === "In Transit" || t.status === "Completed") {
      return NextResponse.json({ error: `Transfer #${t.transferNo} is already approved.` }, { status: 400 });
    }

    if (t.status === "Rejected" || t.status === "Cancelled") {
      return NextResponse.json({ error: `Cannot approve transfer #${t.transferNo} because its status is '${t.status}'.` }, { status: 400 });
    }

    const approvedTransfer = await prisma.$transaction(async (tx) => {
      for (const item of t.items) {
        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: { approvedQuantity: item.requestedQuantity },
        });
      }

      const updated = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: "Approved",
          approvedById: user.id,
          approvedByName: user.name,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Approved",
        description: `Approved stock transfer #${t.transferNo} (${t.sourceWarehouse.name} ➔ ${t.destinationWarehouse.name})`,
        referenceId: t.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Stock Transfer #${t.transferNo} approved successfully.`,
      transfer: approvedTransfer,
    });
  } catch (error: any) {
    console.error("POST /api/transfers/:id/approve error:", error);
    return NextResponse.json({ error: "Failed to approve stock transfer" }, { status: 500 });
  }
}
