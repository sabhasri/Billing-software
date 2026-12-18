import { prisma } from "@/lib/prisma";

/**
 * Central Inventory Normalization & Synchronization Helper.
 * 
 * Ensures that Inventory.currentStock ALWAYS equals SUM(InventoryBatch.quantityAvailable)
 * for the given product and warehouse. If no Inventory record or active batch exists,
 * it auto-creates or repairs them cleanly inside the provided transaction (tx) or global prisma.
 */
export async function syncInventory(productId: string, warehouseId: string, tx?: any): Promise<number> {
  const db = tx ?? prisma;

  // 1. Calculate sum of available quantity across active, non-recalled batches
  const batches = await db.inventoryBatch.findMany({
    where: {
      productId,
      warehouseId,
      isRecalled: false,
      quantityAvailable: { gte: 0 },
      status: { notIn: ["Recalled", "Expired", "Disposed"] },
    },
  });

  let totalBatchStock = batches.reduce((sum: number, b: any) => sum + Math.max(0, b.quantityAvailable), 0);

  // 2. Fetch current Inventory record
  let inv = await db.inventory.findFirst({
    where: { productId, warehouseId },
  });

  // 3. Auto-Repair edge case: Product has opening stock or Inventory.currentStock > 0 but no InventoryBatch
  if (batches.length === 0 && inv && inv.currentStock > 0) {
    const prod = await db.product.findUnique({
      where: { id: productId },
      select: { sku: true, purchasePrice: true, sellingPrice: true },
    });

    const batchNumber = `BATCH-AUTO-${prod?.sku || productId.slice(0, 6)}`;
    const createdBatch = await db.inventoryBatch.create({
      data: {
        productId,
        warehouseId,
        batchNumber,
        quantityReceived: inv.currentStock,
        quantityAvailable: inv.currentStock,
        quantitySold: 0,
        unitCost: prod?.purchasePrice ? Number(prod.purchasePrice) : 0,
        sellingPrice: prod?.sellingPrice ? Number(prod.sellingPrice) : 0,
        status: "Active",
      },
    });

    totalBatchStock = inv.currentStock;
  }

  // 4. Update or Create Inventory record to strictly match totalBatchStock
  if (inv) {
    if (inv.currentStock !== totalBatchStock) {
      await db.inventory.update({
        where: { id: inv.id },
        data: { currentStock: totalBatchStock },
      });
    }
  } else {
    await db.inventory.create({
      data: {
        productId,
        warehouseId,
        currentStock: totalBatchStock,
      },
    });
  }

  // 5. Update Product status safely
  try {
    const { updateProductStockStatus } = await import("@/lib/stockStatusEngine");
    await updateProductStockStatus(productId, totalBatchStock, "System", db);
  } catch (err) {
    // Non-blocking stock status recalculation
  }

  return totalBatchStock;
}
