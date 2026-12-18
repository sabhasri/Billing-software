import { prisma } from "@/lib/prisma";
import { syncInventory } from "@/lib/inventorySync";

export interface CreateMovementParams {
  productId: string;
  warehouseId: string;
  userId: string;
  movementType:
    | "Opening Stock"
    | "Purchase"
    | "Purchase Return"
    | "Purchase Return Cancellation"
    | "Sale"
    | "Sale Cancellation"
    | "Sales Return"
    | "Sales Return Cancellation"
    | "Transfer Out"
    | "Transfer In"
    | "Adjustment Increase"
    | "Adjustment Decrease"
    | "Stock Count"
    | "Damage"
    | "Expired"
    | "Lost"
    | "Manual Correction";
  referenceType?: "Purchase" | "Sale" | "Transfer" | "Adjustment" | "Opening Stock" | "Manual" | "GRN" | "PurchaseReturn" | "Sale COGS";
  referenceId?: string;
  quantity: number; // positive for addition, negative for reduction
  unitCost?: number;
  sourceWarehouseId?: string;
  destWarehouseId?: string;
  remarks?: string;
  status?: "Completed" | "Pending" | "Cancelled";
  tx?: any; // Prisma transaction instance
}

/**
 * Central Helper to automatically record an immutable Stock Movement
 * and maintain current stock levels accurately in Prisma PostgreSQL.
 */
export async function recordStockMovement(params: CreateMovementParams) {
  const db = params.tx || prisma;

  // 1. Fetch current inventory stock for calculation of previous & new stock
  let inv = await db.inventory.findFirst({
    where: { warehouseId: params.warehouseId, productId: params.productId },
  });

  const previousStock = inv ? inv.currentStock : 0;
  const newStock = previousStock + params.quantity;

  if (newStock < 0) {
    console.warn(`Warning: Stock movement for product ${params.productId} in warehouse ${params.warehouseId} results in negative stock (${newStock}).`);
  }

  // 2. Synchronize Inventory table
  if (inv) {
    await db.inventory.update({
      where: { id: inv.id },
      data: { currentStock: newStock },
    });
  } else {
    await db.inventory.create({
      data: {
        warehouseId: params.warehouseId,
        productId: params.productId,
        currentStock: Math.max(0, newStock),
      },
    });
  }

  // Fetch product purchase price if unitCost not explicitly supplied
  let cost = params.unitCost;
  if (cost === undefined || cost === null) {
    const prod = await db.product.findUnique({
      where: { id: params.productId },
      select: { purchasePrice: true },
    });
    cost = prod ? Number(prod.purchasePrice) : 0;
  }

  const totalValue = Math.abs(params.quantity * cost);
  const transactionNo = `TXN-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;

  // 3. Create the InventoryTransaction record
  const transaction = await db.inventoryTransaction.create({
    data: {
      transactionNo,
      warehouseId: params.warehouseId,
      productId: params.productId,
      userId: params.userId,
      movementType: params.movementType,
      transactionType: params.movementType,
      referenceType: params.referenceType || "Manual",
      referenceId: params.referenceId || null,
      quantity: params.quantity,
      previousStock,
      newStock,
      unitCost: cost,
      totalValue,
      sourceWarehouseId: params.sourceWarehouseId || null,
      destWarehouseId: params.destWarehouseId || null,
      remarks: params.remarks || `${params.movementType} entry`,
      notes: params.remarks || `${params.movementType} entry`,
      status: params.status || "Completed",
    },
  });

  // 4. Automatically recalculate & synchronize batch totals with Inventory
  try {
    await syncInventory(params.productId, params.warehouseId, db);
  } catch (err) {
    console.error("Failed to sync inventory in stock movement engine:", err);
  }

  return transaction;
}
