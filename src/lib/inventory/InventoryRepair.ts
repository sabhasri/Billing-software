import { prisma } from "@/lib/prisma";
import { syncInventory } from "@/lib/inventorySync";

export interface InventoryRepairReport {
  repairedProductsCount: number;
  fixedMismatches: string[];
  orphanedBatches: string[];
  orphanedInventory: string[];
}

export async function repairAllInventory(storeId?: string, tx?: any): Promise<InventoryRepairReport> {
  const db = tx ?? prisma;
  const fixedMismatches: string[] = [];
  const orphanedBatches: string[] = [];
  const orphanedInventory: string[] = [];
  let repairedProductsCount = 0;

  // 1. Fetch products (optionally filtered by storeId)
  const products = await db.product.findMany({
    where: storeId ? { storeId } : {},
    select: { id: true, sku: true, name: true },
  });

  const warehouses = await db.warehouse.findMany({
    where: storeId ? { storeId } : {},
    select: { id: true, name: true },
  });

  const warehouseIds = new Set(warehouses.map((w: any) => w.id));
  const productIds = new Set(products.map((p: any) => p.id));

  // 2. Detect & Repair stock mismatches across all product/warehouse combinations
  for (const prod of products) {
    for (const wh of warehouses) {
      const batches = await db.inventoryBatch.findMany({
        where: {
          productId: prod.id,
          warehouseId: wh.id,
          isRecalled: false,
          quantityAvailable: { gte: 0 },
          status: { notIn: ["Recalled", "Expired", "Disposed"] },
        },
      });

      const batchSum = batches.reduce((sum: number, b: any) => sum + Math.max(0, b.quantityAvailable), 0);

      const invRecord = await db.inventory.findFirst({
        where: { productId: prod.id, warehouseId: wh.id },
      });

      const currentStock = invRecord ? invRecord.currentStock : -1;

      if (currentStock !== batchSum) {
        await syncInventory(prod.id, wh.id, db);
        fixedMismatches.push(
          `Product "${prod.name}" (${prod.sku}) in Warehouse "${wh.name}": Repaired stock from ${currentStock} to ${batchSum}`
        );
        repairedProductsCount++;
      }
    }
  }

  // 3. Detect Orphaned Batches (referencing non-existent product or warehouse)
  const allBatches = await db.inventoryBatch.findMany({
    select: { id: true, batchNumber: true, productId: true, warehouseId: true },
  });

  for (const b of allBatches) {
    if (!productIds.has(b.productId) || !warehouseIds.has(b.warehouseId)) {
      orphanedBatches.push(`Orphaned Batch "${b.batchNumber}" (ID: ${b.id}) - Product: ${b.productId}, Warehouse: ${b.warehouseId}`);
    }
  }

  // 4. Detect Orphaned Inventory Records
  const allInv = await db.inventory.findMany({
    select: { id: true, productId: true, warehouseId: true, currentStock: true },
  });

  for (const inv of allInv) {
    if (!productIds.has(inv.productId) || !warehouseIds.has(inv.warehouseId)) {
      orphanedInventory.push(`Orphaned Inventory Record (ID: ${inv.id}) - Product: ${inv.productId}, Warehouse: ${inv.warehouseId}`);
      // Clean up orphaned inventory
      await db.inventory.delete({ where: { id: inv.id } });
    }
  }

  console.log(`[INVENTORY REPAIR COMPLETED] Repaired ${repairedProductsCount} products, Fixed ${fixedMismatches.length} stock mismatches.`);

  return {
    repairedProductsCount,
    fixedMismatches,
    orphanedBatches,
    orphanedInventory,
  };
}
