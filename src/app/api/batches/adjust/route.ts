import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { recordStockMovement } from "@/lib/stockMovement";
import { z } from "zod";

const adjustBatchSchema = z.object({
  batchId: z.string().min(1, "Batch is required"),
  adjustmentQuantity: z.number().int("Adjustment quantity must be an integer"),
  reasonCode: z.enum(["Damage", "Lost", "Expired", "Theft", "Correction", "Write-off"]),
  remarks: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = adjustBatchSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { batchId, adjustmentQuantity, reasonCode, remarks } = validation.data;

    const batch = await prisma.inventoryBatch.findUnique({
      where: { id: batchId },
      include: { product: true, warehouse: true },
    });

    if (!batch) return NextResponse.json({ error: "Batch record not found" }, { status: 404 });

    const newAvailable = batch.quantityAvailable + adjustmentQuantity;
    if (newAvailable < 0) {
      return NextResponse.json(
        { error: `Cannot adjust batch #${batch.batchNumber} below 0. Current available: ${batch.quantityAvailable}, Adjustment: ${adjustmentQuantity}` },
        { status: 400 }
      );
    }

    const updatedBatch = await prisma.$transaction(async (tx) => {
      let newDamaged = batch.quantityDamaged;
      let newStatus = batch.status;

      if (reasonCode === "Damage") newDamaged += Math.abs(adjustmentQuantity);
      if (reasonCode === "Expired") newStatus = "Expired";
      if (reasonCode === "Damage") newStatus = "Damaged";
      if (newAvailable === 0 && newStatus === "Active") newStatus = "Sold Out";

      const updated = await tx.inventoryBatch.update({
        where: { id: batchId },
        data: {
          quantityAvailable: newAvailable,
          quantityDamaged: newDamaged,
          status: newStatus,
          notes: remarks || batch.notes,
        },
      });

      // Record Stock Movement
      const mType = reasonCode === "Damage" ? "Damage" : reasonCode === "Expired" ? "Expired" : reasonCode === "Lost" ? "Lost" : adjustmentQuantity > 0 ? "Adjustment Increase" : "Adjustment Decrease";

      await recordStockMovement({
        productId: batch.productId,
        warehouseId: batch.warehouseId,
        userId: user.id,
        movementType: mType,
        referenceType: "Adjustment",
        referenceId: batch.id,
        quantity: adjustmentQuantity,
        remarks: `Batch #${batch.batchNumber} adjusted (${reasonCode}: ${remarks || "No remarks"})`,
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Batch Adjusted",
        description: `Adjusted batch #${batch.batchNumber} by ${adjustmentQuantity} units (${reasonCode})`,
        referenceId: batch.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Batch #${batch.batchNumber} adjusted successfully (${reasonCode}).`,
      batch: updatedBatch,
    });
  } catch (error: any) {
    console.error("POST /api/batches/adjust error:", error);
    return NextResponse.json({ error: "Failed to adjust batch" }, { status: 500 });
  }
}
