import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { recordStockMovement } from "@/lib/stockMovement";
import { z } from "zod";

const transferBatchSchema = z.object({
  batchId: z.string().min(1, "Batch is required"),
  destinationWarehouseId: z.string().min(1, "Destination warehouse is required"),
  quantity: z.number().int().positive("Transfer quantity must be greater than zero"),
  notes: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = transferBatchSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { batchId, destinationWarehouseId, quantity, notes } = validation.data;

    const sourceBatch = await prisma.inventoryBatch.findUnique({
      where: { id: batchId },
      include: { product: true, warehouse: true },
    });

    if (!sourceBatch) return NextResponse.json({ error: "Source batch not found" }, { status: 404 });

    if (sourceBatch.warehouseId === destinationWarehouseId) {
      return NextResponse.json({ error: "Source and Destination warehouses cannot be the same" }, { status: 400 });
    }

    if (sourceBatch.isRecalled) {
      return NextResponse.json({ error: `Batch #${sourceBatch.batchNumber} is recalled and cannot be transferred.` }, { status: 400 });
    }

    if (sourceBatch.quantityAvailable < quantity) {
      return NextResponse.json(
        { error: `Insufficient stock in batch #${sourceBatch.batchNumber}. Available: ${sourceBatch.quantityAvailable}, Requested: ${quantity}` },
        { status: 400 }
      );
    }

    const destWarehouse = await prisma.warehouse.findUnique({ where: { id: destinationWarehouseId } });
    if (!destWarehouse) return NextResponse.json({ error: "Destination warehouse not found" }, { status: 404 });

    const result = await prisma.$transaction(async (tx) => {
      // 1. Deduct quantity from Source Batch
      const newSourceQty = sourceBatch.quantityAvailable - quantity;
      await tx.inventoryBatch.update({
        where: { id: batchId },
        data: {
          quantityAvailable: newSourceQty,
          status: newSourceQty === 0 ? "Sold Out" : sourceBatch.status,
        },
      });

      // 2. Find or Create Destination Batch preserving batch, lot, serial, expiry
      let destBatch = await tx.inventoryBatch.findFirst({
        where: {
          productId: sourceBatch.productId,
          warehouseId: destinationWarehouseId,
          batchNumber: sourceBatch.batchNumber,
        },
      });

      if (destBatch) {
        destBatch = await tx.inventoryBatch.update({
          where: { id: destBatch.id },
          data: {
            quantityAvailable: destBatch.quantityAvailable + quantity,
            quantityReceived: destBatch.quantityReceived + quantity,
            status: "Active",
          },
        });
      } else {
        destBatch = await tx.inventoryBatch.create({
          data: {
            productId: sourceBatch.productId,
            warehouseId: destinationWarehouseId,
            batchNumber: sourceBatch.batchNumber,
            lotNumber: sourceBatch.lotNumber,
            serialNumber: sourceBatch.serialNumber,
            manufacturingDate: sourceBatch.manufacturingDate,
            expiryDate: sourceBatch.expiryDate,
            supplierId: sourceBatch.supplierId,
            quantityReceived: quantity,
            quantityAvailable: quantity,
            unitCost: sourceBatch.unitCost,
            sellingPrice: sourceBatch.sellingPrice,
            status: sourceBatch.status,
            notes: notes || `Transferred from ${sourceBatch.warehouse.name}`,
          },
        });
      }

      // 3. Record Stock Movements for both warehouses
      await recordStockMovement({
        productId: sourceBatch.productId,
        warehouseId: sourceBatch.warehouseId,
        userId: user.id,
        movementType: "Transfer Out",
        referenceType: "Transfer",
        referenceId: sourceBatch.id,
        quantity: -quantity,
        destWarehouseId: destinationWarehouseId,
        remarks: `Batch #${sourceBatch.batchNumber} transferred to ${destWarehouse.name}`,
        tx,
      });

      await recordStockMovement({
        productId: sourceBatch.productId,
        warehouseId: destinationWarehouseId,
        userId: user.id,
        movementType: "Transfer In",
        referenceType: "Transfer",
        referenceId: destBatch.id,
        quantity: quantity,
        sourceWarehouseId: sourceBatch.warehouseId,
        remarks: `Batch #${sourceBatch.batchNumber} received from ${sourceBatch.warehouse.name}`,
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Completed",
        description: `Transferred ${quantity} units of batch #${sourceBatch.batchNumber} from "${sourceBatch.warehouse.name}" to "${destWarehouse.name}"`,
        referenceId: sourceBatch.id,
        tx,
      });

      return { sourceBatch, destBatch };
    });

    return NextResponse.json({
      success: true,
      message: `Batch #${sourceBatch.batchNumber} transferred successfully.`,
      result,
    });
  } catch (error: any) {
    console.error("POST /api/batches/transfer error:", error);
    return NextResponse.json({ error: "Failed to transfer batch" }, { status: 500 });
  }
}
