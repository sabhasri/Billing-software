import { prisma } from "@/lib/prisma";
import { validateStockAvailability } from "./StockValidator";
import { allocateBatches } from "./BatchAllocator";
import { syncInventory } from "./InventorySync";
import { recordStockMovement } from "./StockMovementEngine";
import { InventoryLogger } from "./InventoryLogger";
import { InventoryOperationParams, InventoryOperationResult, BatchAllocationItem } from "./InventoryTypes";

export class InventoryEngine {
  /**
   * Process Stock Sale with pre-validation, FEFO/FIFO batch allocation, deduction, and movement log inside a transaction.
   */
  static async processSale(params: InventoryOperationParams): Promise<InventoryOperationResult> {
    const db = params.tx ?? prisma;
    const allocationsPerItem: Record<string, BatchAllocationItem[]> = {};
    let totalValueProcessed = 0;

    // 1. Stock Pre-Validation
    for (const item of params.items) {
      const valRes = await validateStockAvailability(item.productId, params.warehouseId, item.quantity, db);
      if (!valRes.isValid) {
        throw new Error(valRes.errors.join(" "));
      }
    }

    // 2. Batch Allocation & Deduction
    for (const item of params.items) {
      const prod = await db.product.findUnique({ where: { id: item.productId } });
      const valuationMethod = prod?.valuationMethod || "FEFO";

      const allocRes = await allocateBatches(
        item.productId,
        params.warehouseId,
        item.quantity,
        valuationMethod,
        db
      );

      if (!allocRes.isFullyAllocated) {
        throw new Error(allocRes.errors.join(" "));
      }

      allocationsPerItem[item.productId] = allocRes.allocations;

      for (const alloc of allocRes.allocations) {
        const batch = await db.inventoryBatch.findUnique({ where: { id: alloc.inventoryBatchId } });
        if (batch) {
          const newAvail = batch.quantityAvailable - alloc.allocatedQuantity;
          await db.inventoryBatch.update({
            where: { id: batch.id },
            data: {
              quantityAvailable: newAvail,
              quantitySold: batch.quantitySold + alloc.allocatedQuantity,
              status: newAvail === 0 ? "Sold Out" : batch.status,
            },
          });
        }

        totalValueProcessed += alloc.allocatedQuantity * alloc.unitCost;

        await recordStockMovement({
          productId: item.productId,
          warehouseId: params.warehouseId,
          userId: params.userId,
          movementType: "Sale",
          referenceType: "Sale",
          referenceId: params.referenceId || undefined,
          quantity: -alloc.allocatedQuantity,
          unitCost: alloc.unitCost,
          remarks: params.remarks || `Sale transaction for ${item.productId}`,
          tx: db,
        });
      }

      await syncInventory(item.productId, params.warehouseId, db);
    }

    InventoryLogger.info("InventoryEngine", `Successfully processed sale for ${params.items.length} item(s).`);

    return {
      success: true,
      allocationsPerItem,
      totalValueProcessed,
    };
  }

  /**
   * Process Purchase GRN / Stock Receiving inside a transaction.
   */
  static async processPurchase(params: InventoryOperationParams): Promise<InventoryOperationResult> {
    const db = params.tx ?? prisma;
    let totalValueProcessed = 0;

    for (const item of params.items) {
      const prod = await db.product.findUnique({ where: { id: item.productId } });
      const costPrice = item.unitCost || Number(prod?.purchasePrice || 0);
      const sellingPrice = item.sellingPrice || Number(prod?.sellingPrice || 0);
      const batchNumber = item.batchNumber || `BATCH-PURCHASE-${Date.now().toString().slice(-6)}`;

      await db.inventoryBatch.create({
        data: {
          productId: item.productId,
          warehouseId: params.warehouseId,
          batchNumber,
          quantityReceived: item.quantity,
          quantityAvailable: item.quantity,
          quantitySold: 0,
          unitCost: costPrice,
          sellingPrice: sellingPrice,
          expiryDate: item.expiryDate || null,
          status: "Active",
        },
      });

      totalValueProcessed += item.quantity * costPrice;

      await recordStockMovement({
        productId: item.productId,
        warehouseId: params.warehouseId,
        userId: params.userId,
        movementType: "Purchase",
        referenceType: "Purchase",
        referenceId: params.referenceId || undefined,
        quantity: item.quantity,
        unitCost: costPrice,
        remarks: params.remarks || `Purchase received for ${item.productId}`,
        tx: db,
      });

      await syncInventory(item.productId, params.warehouseId, db);
    }

    InventoryLogger.info("InventoryEngine", `Successfully processed purchase for ${params.items.length} item(s).`);

    return {
      success: true,
      totalValueProcessed,
    };
  }

  /**
   * Process Stock Return (Customer Return / Supplier Return) inside a transaction.
   *
   * `reverse: true` undoes a previously-posted return of the given type (e.g. cancelling
   * a posted Sales Return hands the stock back out instead of back in). This keeps every
   * return/cancel path going through InventoryBatch + syncInventory() so Inventory.currentStock
   * never drifts from SUM(InventoryBatch.quantityAvailable) — see BUG-001 in the audit's
   * BUG_AND_ERROR_REPORT.md for the data-integrity issue this closes.
   */
  static async processReturn(params: InventoryOperationParams & { returnType: "Sales Return" | "Purchase Return"; reverse?: boolean }): Promise<InventoryOperationResult> {
    const db = params.tx ?? prisma;
    let totalValueProcessed = 0;
    const reverse = params.reverse === true;
    const isSalesReturn = params.returnType === "Sales Return";
    // Sales Return (not reversed): goods come back from the customer -> stock increases.
    // Sales Return (reversed, i.e. cancelling a posted return): stock goes back out.
    // Purchase Return (not reversed): goods go back to the supplier -> stock decreases.
    // Purchase Return (reversed, i.e. cancelling a posted return): stock comes back in.
    const addsStock = isSalesReturn ? !reverse : reverse;
    const movementType = reverse
      ? (isSalesReturn ? "Sales Return Cancellation" : "Purchase Return Cancellation")
      : (isSalesReturn ? "Sales Return" : "Purchase Return");
    const referenceType = isSalesReturn ? "Sale" : "Purchase";

    for (const item of params.items) {
      const activeBatch = await db.inventoryBatch.findFirst({
        where: { productId: item.productId, warehouseId: params.warehouseId, status: "Active" },
        orderBy: { createdAt: "desc" },
      });

      const costPrice = item.unitCost || (activeBatch ? Number(activeBatch.unitCost) : 0);

      if (activeBatch) {
        await db.inventoryBatch.update({
          where: { id: activeBatch.id },
          data: addsStock
            ? { quantityAvailable: { increment: item.quantity } }
            : { quantityAvailable: { decrement: item.quantity } },
        });
      }

      await recordStockMovement({
        productId: item.productId,
        warehouseId: params.warehouseId,
        userId: params.userId,
        movementType,
        referenceType,
        referenceId: params.referenceId || undefined,
        quantity: addsStock ? item.quantity : -item.quantity,
        unitCost: costPrice,
        remarks: params.remarks || `${movementType} for ${item.productId}`,
        tx: db,
      });

      totalValueProcessed += item.quantity * costPrice;
      await syncInventory(item.productId, params.warehouseId, db);
    }

    return { success: true, totalValueProcessed };
  }

  /**
   * Reverse the exact batch-level stock effect of a previously processed Sale (used when a
   * Sale's status is moved to Void/Cancelled/Voided/Refunded/Returned via PUT /api/sales/[id]).
   *
   * IMPORTANT — what `item.batchId` is: SalesTransactionEngine.createSale stores
   * `alloc.productBatchId` in SaleItem.batchId, i.e. a ProductBatch id (the schema's
   * SaleItem.batch relation points at ProductBatch), NOT an InventoryBatch id. So it cannot be
   * looked up with inventoryBatch.findUnique. Instead the InventoryBatch is resolved the same
   * way allocateBatches paired them: ProductBatch (productId + batchNumber) -> the
   * InventoryBatch with that productId + batchNumber, in the warehouse the sale actually drew
   * stock from. The sale has no warehouse column, so that warehouse is read from the sale's own
   * "Sale" InventoryTransaction rows (referenceType "Sale", referenceId = sale id).
   * SaleItem.batchId keeps meaning "ProductBatch id" for every other reader.
   *
   * A null batchId (unsaved barcode / ITEM-NS-* items) was never drawn from stock and is skipped.
   * See BUG-002 in docs/audit/BUG_AND_ERROR_REPORT.md.
   */
  static async reverseSaleItems(params: {
    userId: string;
    items: Array<{ productId: string; batchId: string | null; quantity: number }>;
    referenceId: string;
    remarks?: string;
    tx: any;
  }): Promise<void> {
    const db = params.tx;

    // Warehouse(s) each product was sold out of, taken from the original sale movements.
    const saleMovements: Array<{ productId: string; warehouseId: string }> =
      await db.inventoryTransaction.findMany({
        where: { referenceType: "Sale", referenceId: params.referenceId, movementType: "Sale" },
        select: { productId: true, warehouseId: true },
      });
    const warehousesByProduct = new Map<string, Set<string>>();
    for (const m of saleMovements) {
      if (!warehousesByProduct.has(m.productId)) warehousesByProduct.set(m.productId, new Set());
      warehousesByProduct.get(m.productId)!.add(m.warehouseId);
    }

    for (const item of params.items) {
      if (!item.batchId) continue; // no batch tracking (e.g. unsaved item): nothing was deducted, nothing to restore

      // SaleItem.batchId is a ProductBatch id; translate it to the InventoryBatch it came from.
      const productBatch = await db.productBatch.findUnique({ where: { id: item.batchId } });
      if (!productBatch) {
        console.warn(`[reverseSaleItems] ProductBatch ${item.batchId} not found for sale ${params.referenceId}; ${item.quantity} unit(s) of product ${item.productId} NOT restored.`);
        continue;
      }

      const warehouseIds = warehousesByProduct.get(item.productId);
      const candidates = await db.inventoryBatch.findMany({
        where: {
          productId: item.productId,
          batchNumber: productBatch.batchNumber,
          ...(warehouseIds && warehouseIds.size > 0 ? { warehouseId: { in: Array.from(warehouseIds) } } : {}),
        },
        orderBy: { receivedDate: "asc" },
      });

      // Prefer a batch that actually has this much recorded as sold (so a same-numbered batch
      // we never sold from is not touched); fall back to the first match.
      const batch = candidates.find((b: any) => b.quantitySold >= item.quantity) ?? candidates[0];
      if (!batch) {
        console.warn(`[reverseSaleItems] No InventoryBatch "${productBatch.batchNumber}" for product ${item.productId} (sale ${params.referenceId}); ${item.quantity} unit(s) NOT restored.`);
        continue;
      }
      if (candidates.length > 1) {
        console.warn(`[reverseSaleItems] ${candidates.length} InventoryBatch rows share batch "${productBatch.batchNumber}" for product ${item.productId}; restored to ${batch.id}.`);
      }

      await db.inventoryBatch.update({
        where: { id: batch.id },
        data: {
          quantityAvailable: { increment: item.quantity },
          quantitySold: Math.max(0, batch.quantitySold - item.quantity),
          // Only a batch that sold out becomes sellable again; never revive Recalled/Expired/Disposed.
          status: batch.status === "Sold Out" ? "Active" : batch.status,
        },
      });

      await recordStockMovement({
        productId: item.productId,
        warehouseId: batch.warehouseId,
        userId: params.userId,
        movementType: "Sale Cancellation",
        referenceType: "Sale",
        referenceId: params.referenceId,
        quantity: item.quantity,
        unitCost: Number(batch.unitCost),
        remarks: params.remarks || "Reversal of Sale",
        tx: db,
      });
    }
  }

  /**
   * Process (or reverse) a Purchase Return's stock effect against the EXACT InventoryBatch
   * each return line specifies, instead of guessing "the most recently created Active batch"
   * the way processReturn does for a generic return with no batch linkage.
   *
   * Fixes BUG-009 in docs/audit/BUG_AND_ERROR_REPORT.md: goes through this one recordStockMovement
   * + syncInventory() call per item instead of PurchaseReturnEngine hand-editing
   * Inventory.currentStock / InventoryBatch directly and writing its own ad-hoc
   * InventoryTransaction row. Also backs BUG-010: the batch to debit/credit is resolved by the
   * caller (PurchaseReturnEngine.createReturn), which now derives it from the originating
   * GRN/Invoice line wherever possible instead of defaulting to "most recent" — this method
   * just acts on whatever batchId it's given, so items with no resolvable batch are the
   * caller's responsibility to filter out (there is nothing here to debit/credit otherwise).
   */
  static async processReturnByBatch(params: {
    userId: string;
    items: Array<{ productId: string; batchId: string; quantity: number }>;
    referenceId: string;
    remarks?: string;
    reverse?: boolean;
    tx: any;
  }): Promise<void> {
    const db = params.tx;
    const reverse = params.reverse === true;
    const movementType = reverse ? "Purchase Return Cancellation" : "Purchase Return";

    for (const item of params.items) {
      const batch = await db.inventoryBatch.findUnique({ where: { id: item.batchId } });
      if (!batch) continue; // defensive: batch row no longer exists

      const newAvailable = reverse
        ? batch.quantityAvailable + item.quantity
        : Math.max(0, batch.quantityAvailable - item.quantity);
      const newReturned = reverse
        ? Math.max(0, batch.quantityReturned - item.quantity)
        : batch.quantityReturned + item.quantity;

      await db.inventoryBatch.update({
        where: { id: batch.id },
        data: { quantityAvailable: newAvailable, quantityReturned: newReturned },
      });

      await recordStockMovement({
        productId: item.productId,
        warehouseId: batch.warehouseId,
        userId: params.userId,
        movementType,
        referenceType: "Purchase",
        referenceId: params.referenceId,
        quantity: reverse ? item.quantity : -item.quantity,
        unitCost: Number(batch.unitCost),
        remarks: params.remarks || movementType,
        tx: db,
      });
    }
  }

  /**
   * Process Inter-Warehouse Stock Transfer inside a transaction.
   */
  static async transferStock(params: InventoryOperationParams & { sourceWarehouseId: string; destWarehouseId: string }): Promise<InventoryOperationResult> {
    const db = params.tx ?? prisma;
    let totalValueProcessed = 0;

    for (const item of params.items) {
      // Allocate from source warehouse
      const allocRes = await allocateBatches(item.productId, params.sourceWarehouseId, item.quantity, "FEFO", db);
      if (!allocRes.isFullyAllocated) {
        throw new Error(`Transfer failed: Insufficient stock in source warehouse for product ${item.productId}`);
      }

      for (const alloc of allocRes.allocations) {
        // Deduct from source batch
        await db.inventoryBatch.update({
          where: { id: alloc.inventoryBatchId },
          data: { quantityAvailable: { decrement: alloc.allocatedQuantity } },
        });

        // Add batch to destination warehouse
        await db.inventoryBatch.create({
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

        totalValueProcessed += alloc.allocatedQuantity * alloc.unitCost;

        await recordStockMovement({
          productId: item.productId,
          warehouseId: params.sourceWarehouseId,
          userId: params.userId,
          movementType: "Transfer Out",
          referenceType: "Transfer",
          referenceId: params.referenceId || undefined,
          quantity: -alloc.allocatedQuantity,
          unitCost: alloc.unitCost,
          destWarehouseId: params.destWarehouseId,
          remarks: `Transferred to Warehouse ${params.destWarehouseId}`,
          tx: db,
        });

        await recordStockMovement({
          productId: item.productId,
          warehouseId: params.destWarehouseId,
          userId: params.userId,
          movementType: "Transfer In",
          referenceType: "Transfer",
          referenceId: params.referenceId || undefined,
          quantity: alloc.allocatedQuantity,
          unitCost: alloc.unitCost,
          sourceWarehouseId: params.sourceWarehouseId,
          remarks: `Transferred from Warehouse ${params.sourceWarehouseId}`,
          tx: db,
        });
      }

      await syncInventory(item.productId, params.sourceWarehouseId, db);
      await syncInventory(item.productId, params.destWarehouseId, db);
    }

    return { success: true, totalValueProcessed };
  }

  /**
   * Process Stock Adjustment (Increase or Decrease) inside a transaction.
   */
  static async adjustStock(params: InventoryOperationParams & { adjustmentType: "Increase" | "Decrease" }): Promise<InventoryOperationResult> {
    const db = params.tx ?? prisma;
    let totalValueProcessed = 0;

    for (const item of params.items) {
      const prod = await db.product.findUnique({ where: { id: item.productId } });
      const costPrice = item.unitCost || Number(prod?.purchasePrice || 0);

      if (params.adjustmentType === "Increase") {
        await db.inventoryBatch.create({
          data: {
            productId: item.productId,
            warehouseId: params.warehouseId,
            batchNumber: `BATCH-ADJ-${Date.now().toString().slice(-6)}`,
            quantityReceived: item.quantity,
            quantityAvailable: item.quantity,
            quantitySold: 0,
            unitCost: costPrice,
            sellingPrice: Number(prod?.sellingPrice || 0),
            status: "Active",
          },
        });

        await recordStockMovement({
          productId: item.productId,
          warehouseId: params.warehouseId,
          userId: params.userId,
          movementType: "Adjustment Increase",
          referenceType: "Adjustment",
          referenceId: params.referenceId || undefined,
          quantity: item.quantity,
          unitCost: costPrice,
          remarks: params.remarks || "Stock Adjustment Increase",
          tx: db,
        });
      } else {
        const allocRes = await allocateBatches(item.productId, params.warehouseId, item.quantity, "FEFO", db);
        if (!allocRes.isFullyAllocated) {
          throw new Error(`Adjustment failed: Insufficient stock for product ${item.productId}`);
        }

        for (const alloc of allocRes.allocations) {
          await db.inventoryBatch.update({
            where: { id: alloc.inventoryBatchId },
            data: { quantityAvailable: { decrement: alloc.allocatedQuantity } },
          });

          await recordStockMovement({
            productId: item.productId,
            warehouseId: params.warehouseId,
            userId: params.userId,
            movementType: "Adjustment Decrease",
            referenceType: "Adjustment",
            referenceId: params.referenceId || undefined,
            quantity: -alloc.allocatedQuantity,
            unitCost: alloc.unitCost,
            remarks: params.remarks || "Stock Adjustment Decrease",
            tx: db,
          });
        }
      }

      totalValueProcessed += item.quantity * costPrice;
      await syncInventory(item.productId, params.warehouseId, db);
    }

    return { success: true, totalValueProcessed };
  }
}
