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
    const denied = await requirePermission("inventory.approve");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const adj = await prisma.inventoryAdjustment.findUnique({
      where: { id },
      include: { product: true, warehouse: true },
    });

    if (!adj) {
      return NextResponse.json({ error: "Adjustment record not found" }, { status: 404 });
    }

    if (adj.status === "Approved") {
      return NextResponse.json({ error: `Adjustment #${adj.adjustmentNo} is already approved.` }, { status: 400 });
    }

    if (adj.status === "Rejected" || adj.status === "Cancelled") {
      return NextResponse.json({ error: `Cannot approve adjustment #${adj.adjustmentNo} because its status is '${adj.status}'.` }, { status: 400 });
    }

    // Get current warehouse inventory record inside transaction
    const approvedResult = await prisma.$transaction(async (tx) => {
      let inv = await tx.inventory.findFirst({
        where: { warehouseId: adj.warehouseId, productId: adj.productId },
      });

      if (!inv) {
        inv = await tx.inventory.create({
          data: { warehouseId: adj.warehouseId, productId: adj.productId, currentStock: 0 },
        });
      }

      const currentStock = inv.currentStock;
      const delta = adj.adjustmentQuantity; // signed value: + or -
      const newStock = currentStock + delta;

      if (newStock < 0) {
        throw new Error(`Cannot approve adjustment. Live stock (${currentStock}) is insufficient for reduction of ${Math.abs(delta)}.`);
      }

      // 1. Update Warehouse Inventory Stock
      await tx.inventory.update({
        where: { id: inv.id },
        data: { currentStock: newStock },
      });

      // 2. Map movement type
      let mType: any = "Adjustment Increase";
      if (adj.adjustmentType === "Damage") mType = "Damage";
      else if (adj.adjustmentType === "Expired") mType = "Expired";
      else if (adj.adjustmentType === "Lost") mType = "Lost";
      else if (adj.adjustmentType === "Stock Count") mType = "Stock Count";
      else if (adj.adjustmentType === "Manual Correction") mType = "Manual Correction";
      else if (delta < 0) mType = "Adjustment Decrease";

      // 3. Record Automatic Stock Movement (InventoryTransaction)
      const txnNo = `TXN-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;
      await tx.inventoryTransaction.create({
        data: {
          transactionNo: txnNo,
          warehouseId: adj.warehouseId,
          productId: adj.productId,
          userId: user.id,
          movementType: mType,
          transactionType: "Adjustment",
          referenceType: "Adjustment",
          referenceId: adj.id,
          quantity: delta,
          previousStock: currentStock,
          newStock,
          unitCost: Number(adj.unitCost),
          totalValue: Number(adj.totalValue),
          remarks: `Adjustment #${adj.adjustmentNo} Approved: ${adj.reason}`,
          notes: adj.reason,
          status: "Completed",
        },
      });

      // 4. Update Adjustment Record to Approved
      const updatedAdj = await tx.inventoryAdjustment.update({
        where: { id },
        data: {
          status: "Approved",
          approvedById: user.id,
          approvedByName: user.name,
          approvedAt: new Date(),
          oldQuantity: currentStock,
          newQuantity: newStock,
        },
      });

      // 5. Create Audit Log Entry
      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Adjustment Approved",
        description: `Approved adjustment #${adj.adjustmentNo} (${mType} ${delta} units of "${adj.product.name}" in warehouse "${adj.warehouse.name}")`,
        referenceId: adj.id,
        tx,
      });

      return updatedAdj;
    });

    return NextResponse.json({
      success: true,
      message: `Adjustment #${adj.adjustmentNo} approved successfully and stock updated.`,
      adjustment: approvedResult,
    });
  } catch (error: any) {
    console.error("POST /api/inventory/adjustments/:id/approve error:", error);
    return NextResponse.json({ error: error?.message || "Failed to approve adjustment" }, { status: 500 });
  }
}
