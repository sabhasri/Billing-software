import { prisma } from "@/lib/prisma";
import { syncInventory } from "@/lib/inventorySync";
import { allocateBatches } from "@/lib/inventory/BatchAllocator";
import { recordStockMovement } from "@/lib/inventory/StockMovementEngine";
import { InventoryLogger } from "@/lib/inventory/InventoryLogger";

export interface WarehouseStockSummary {
  warehouseId: string;
  warehouseName: string;
  totalProductsCount: number;
  totalUnitsAvailable: number;
  totalValuation: number;
}

export interface InterWarehouseTransferParams {
  storeId: string;
  userId: string;
  sourceWarehouseId: string;
  destWarehouseId: string;
  items: Array<{
    productId: string;
    quantity: number;
  }>;
  remarks?: string;
  tx?: any;
}

export class WarehouseSyncEngine {
  /**
   * Calculate total warehouse stock summary across all active batches in a warehouse.
   */
  static async getWarehouseStockSummary(warehouseId: string, tx?: any): Promise<WarehouseStockSummary> {
    const db = tx ?? prisma;

    const warehouse = await db.warehouse.findUnique({
      where: { id: warehouseId },
    });

    if (!warehouse) {
      throw new Error(`Warehouse with ID "${warehouseId}" not found.`);
    }

    const batches = await db.inventoryBatch.findMany({
      where: {
        warehouseId,
        isRecalled: false,
        quantityAvailable: { gt: 0 },
        status: { notIn: ["Recalled", "Expired", "Disposed"] },
      },
      select: {
        productId: true,
        quantityAvailable: true,
        unitCost: true,
      },
    });

    const uniqueProducts = new Set(batches.map((b: any) => b.productId));
    const totalUnitsAvailable = batches.reduce((sum: number, b: any) => sum + b.quantityAvailable, 0);
    const totalValuation = batches.reduce((sum: number, b: any) => sum + b.quantityAvailable * Number(b.unitCost || 0), 0);

    return {
      warehouseId,
      warehouseName: warehouse.name,
      totalProductsCount: uniqueProducts.size,
      totalUnitsAvailable,
      totalValuation: Number(totalValuation.toFixed(2)),
    };
  }

  /**
   * Execute inter-warehouse transfer with source stock pre-validation, batch deduction,
   * destination batch creation, stock movement logging, and dual-warehouse inventory sync.
   */
  static async transferStock(params: InterWarehouseTransferParams) {
    const db = params.tx ?? prisma;

    if (params.sourceWarehouseId === params.destWarehouseId) {
      throw new Error("Source and destination warehouses cannot be the same.");
    }

    const sourceWh = await db.warehouse.findUnique({ where: { id: params.sourceWarehouseId } });
    if (!sourceWh) throw new Error(`Source Warehouse "${params.sourceWarehouseId}" not found.`);

    const destWh = await db.warehouse.findUnique({ where: { id: params.destWarehouseId } });
    if (!destWh) throw new Error(`Destination Warehouse "${params.destWarehouseId}" not found.`);

    const transferNo = `TR-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`;

    const executeTransfer = async (tx: any) => {
      console.log(`[WAREHOUSE SYNC ENGINE] Transferring stock from "${sourceWh.name}" to "${destWh.name}"...`);

      for (const item of params.items) {
        if (item.quantity <= 0) {
          throw new Error("Transfer quantity must be a positive integer.");
        }

        // 1. Allocate batches from source warehouse
        const allocRes = await allocateBatches(item.productId, params.sourceWarehouseId, item.quantity, "FEFO", tx);
        if (!allocRes.isFullyAllocated) {
          throw new Error(
            `Transfer failed: Insufficient stock for product "${item.productId}" in source warehouse "${sourceWh.name}". Shortage: ${allocRes.shortageQuantity}`
          );
        }

        for (const alloc of allocRes.allocations) {
          // Deduct from source inventory batch
          await tx.inventoryBatch.update({
            where: { id: alloc.inventoryBatchId },
            data: { quantityAvailable: { decrement: alloc.allocatedQuantity } },
          });

          // Create or increment batch in destination warehouse
          await tx.inventoryBatch.create({
            data: {
              productId: item.productId,
              warehouseId: params.destWarehouseId,
              batchNumber: `${alloc.batchNumber}-TR`,
              quantityReceived: alloc.allocatedQuantity,
              quantityAvailable: alloc.allocatedQuantity,
              quantitySold: 0,
              unitCost: alloc.unitCost,
              sellingPrice: alloc.sellingPrice,
              expiryDate: alloc.expiryDate || null,
              status: "Active",
            },
          });

          // Record Transfer Out movement for source warehouse
          await recordStockMovement({
            productId: item.productId,
            warehouseId: params.sourceWarehouseId,
            userId: params.userId,
            movementType: "Transfer Out",
            referenceType: "Transfer",
            referenceId: transferNo,
            quantity: -alloc.allocatedQuantity,
            unitCost: alloc.unitCost,
            destWarehouseId: params.destWarehouseId,
            remarks: params.remarks || `Transferred to ${destWh.name} (#${transferNo})`,
            tx,
          });

          // Record Transfer In movement for destination warehouse
          await recordStockMovement({
            productId: item.productId,
            warehouseId: params.destWarehouseId,
            userId: params.userId,
            movementType: "Transfer In",
            referenceType: "Transfer",
            referenceId: transferNo,
            quantity: alloc.allocatedQuantity,
            unitCost: alloc.unitCost,
            sourceWarehouseId: params.sourceWarehouseId,
            remarks: params.remarks || `Transferred from ${sourceWh.name} (#${transferNo})`,
            tx,
          });
        }

        // Synchronize Inventory.currentStock for both source and destination warehouses
        const srcStock = await syncInventory(item.productId, params.sourceWarehouseId, tx);
        const destStock = await syncInventory(item.productId, params.destWarehouseId, tx);

        InventoryLogger.info(
          "WarehouseSyncEngine",
          `Transfer complete for Product ${item.productId}. Source stock: ${srcStock}, Dest stock: ${destStock}`
        );
      }

      return {
        success: true,
        transferNo,
        itemsTransferred: params.items.length,
      };
    };

    if (params.tx) {
      return executeTransfer(params.tx);
    } else {
      return prisma.$transaction(executeTransfer);
    }
  }

  /**
   * Repair warehouse inventory mismatches and report orphaned batches/inventory records.
   */
  static async repairWarehouse(warehouseId: string, tx?: any) {
    const db = tx ?? prisma;
    const fixedMismatches: string[] = [];
    const orphanedBatches: string[] = [];
    const orphanedInventory: string[] = [];

    const warehouse = await db.warehouse.findUnique({ where: { id: warehouseId } });
    if (!warehouse) throw new Error(`Warehouse "${warehouseId}" not found.`);

    const products = await db.product.findMany({ select: { id: true, name: true, sku: true } });
    const productIds = new Set(products.map((p: any) => p.id));

    for (const prod of products) {
      const batches = await db.inventoryBatch.findMany({
        where: {
          productId: prod.id,
          warehouseId,
          isRecalled: false,
          quantityAvailable: { gte: 0 },
          status: { notIn: ["Recalled", "Expired", "Disposed"] },
        },
      });

      const batchTotal = batches.reduce((sum: number, b: any) => sum + Math.max(0, b.quantityAvailable), 0);
      const inv = await db.inventory.findFirst({ where: { productId: prod.id, warehouseId } });
      const currentStock = inv ? inv.currentStock : -1;

      if (currentStock !== batchTotal) {
        await syncInventory(prod.id, warehouseId, db);
        fixedMismatches.push(`Product "${prod.name}" (${prod.sku}): Repaired stock from ${currentStock} to ${batchTotal}`);
      }
    }

    // Detect orphaned batches in warehouse
    const warehouseBatches = await db.inventoryBatch.findMany({
      where: { warehouseId },
      select: { id: true, batchNumber: true, productId: true },
    });

    for (const b of warehouseBatches) {
      if (!productIds.has(b.productId)) {
        orphanedBatches.push(`Orphaned Batch "${b.batchNumber}" (ID: ${b.id}) - Non-existent product ${b.productId}`);
      }
    }

    // Detect orphaned inventory in warehouse
    const warehouseInv = await db.inventory.findMany({
      where: { warehouseId },
      select: { id: true, productId: true },
    });

    for (const inv of warehouseInv) {
      if (!productIds.has(inv.productId)) {
        orphanedInventory.push(`Orphaned Inventory Record (ID: ${inv.id}) - Non-existent product ${inv.productId}`);
        await db.inventory.delete({ where: { id: inv.id } });
      }
    }

    return {
      warehouseId,
      warehouseName: warehouse.name,
      fixedMismatchesCount: fixedMismatches.length,
      fixedMismatches,
      orphanedBatches,
      orphanedInventory,
    };
  }
}
