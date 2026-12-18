import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { recordStockMovement } from "@/lib/stockMovement";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const t = await prisma.stockTransfer.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        sourceWarehouse: true,
        destinationWarehouse: true,
      },
    });

    if (!t) {
      return NextResponse.json({ error: "Stock transfer record not found" }, { status: 404 });
    }

    if (t.status !== "Approved" && t.status !== "Pending Approval") {
      return NextResponse.json({ error: `Cannot ship transfer #${t.transferNo} because its status is '${t.status}'.` }, { status: 400 });
    }

    const shippedTransfer = await prisma.$transaction(async (tx) => {
      // 1. Verify and deduct stock from Source Warehouse for each item
      for (const item of t.items) {
        let inv = await tx.inventory.findFirst({
          where: { warehouseId: t.sourceWarehouseId, productId: item.productId },
        });

        const currentStock = inv ? inv.currentStock : 0;
        const shipQty = item.approvedQuantity || item.requestedQuantity;

        if (currentStock < shipQty) {
          throw new Error(`Insufficient stock at source warehouse "${t.sourceWarehouse.name}" for "${item.product.name}". Available: ${currentStock}, Required to ship: ${shipQty}`);
        }

        const newStock = currentStock - shipQty;

        // Deduct source stock
        if (inv) {
          await tx.inventory.update({
            where: { id: inv.id },
            data: { currentStock: newStock },
          });
        }

        // Update shipped quantity on item
        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: { shippedQuantity: shipQty },
        });

        // Record "Transfer Out" Stock Movement
        const txnNo = `TXN-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;
        const pCost = Number(item.product.purchasePrice) || 0;

        await tx.inventoryTransaction.create({
          data: {
            transactionNo: txnNo,
            warehouseId: t.sourceWarehouseId,
            productId: item.productId,
            userId: user.id,
            movementType: "Transfer Out",
            transactionType: "Transfer",
            referenceType: "Transfer",
            referenceId: t.id,
            quantity: -shipQty,
            previousStock: currentStock,
            newStock,
            unitCost: pCost,
            totalValue: shipQty * pCost,
            sourceWarehouseId: t.sourceWarehouseId,
            destWarehouseId: t.destinationWarehouseId,
            remarks: `Outbound Stock Transfer #${t.transferNo} to ${t.destinationWarehouse.name}`,
            notes: `Outbound Stock Transfer #${t.transferNo}`,
            status: "Completed",
          },
        });
      }

      // Update Transfer status to In Transit
      const updated = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: "In Transit",
          shippedAt: new Date(),
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Shipped",
        description: `Dispatched outbound stock shipment for transfer #${t.transferNo} (${t.sourceWarehouse.name} ➔ ${t.destinationWarehouse.name})`,
        referenceId: t.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Stock Transfer #${t.transferNo} shipped and marked In Transit.`,
      transfer: shippedTransfer,
    });
  } catch (error: any) {
    console.error("POST /api/transfers/:id/ship error:", error);
    return NextResponse.json({ error: error?.message || "Failed to ship stock transfer" }, { status: 500 });
  }
}
