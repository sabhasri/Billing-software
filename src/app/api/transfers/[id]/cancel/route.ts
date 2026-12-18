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
    const t = await prisma.stockTransfer.findUnique({ where: { id } });
    if (!t) {
      return NextResponse.json({ error: "Stock transfer record not found" }, { status: 404 });
    }

    if (t.status === "Completed" || t.status === "In Transit") {
      return NextResponse.json({ error: `Cannot cancel stock transfer #${t.transferNo} with status '${t.status}'.` }, { status: 400 });
    }

    const cancelledTransfer = await prisma.$transaction(async (tx) => {
      const updated = await tx.stockTransfer.update({
        where: { id },
        data: { status: "Cancelled" },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Cancelled",
        description: `Cancelled stock transfer #${t.transferNo}`,
        referenceId: t.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Stock Transfer #${t.transferNo} cancelled.`,
      transfer: cancelledTransfer,
    });
  } catch (error: any) {
    console.error("POST /api/transfers/:id/cancel error:", error);
    return NextResponse.json({ error: "Failed to cancel stock transfer" }, { status: 500 });
  }
}
