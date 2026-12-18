import { prisma } from "@/lib/prisma";
import { syncInventory } from "@/lib/inventorySync";
import { recordStockMovement } from "@/lib/inventory/StockMovementEngine";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";

export interface StockAllocationParams {
  productId: string;
  warehouseId: string;
  quantityRequested: number;
  method?: "FEFO" | "FIFO" | "Manual";
  manualBatchId?: string;
}

export interface InventoryAdjustmentParams {
  storeId: string;
  userId: string;
  productId: string;
  warehouseId: string;
  adjustmentType: "Increase" | "Decrease" | "Stock Count" | "Damage" | "Expiry" | "Manual Correction";
  quantity: number;
  batchId?: string;
  reason: string;
  remarks?: string;
}

export class InventoryOptimizationEngine {
  /**
   * Allocate stock using FEFO (First Expired First Out), FIFO (First In First Out), or Manual Batch selection.
   */
  static async allocateStock(params: StockAllocationParams, tx?: any) {
    const db = tx || prisma;
    const { productId, warehouseId, quantityRequested } = params;

    if (quantityRequested <= 0) {
      throw new Error("Requested allocation quantity must be greater than zero.");
    }

    const product = await db.product.findUnique({ where: { id: productId } });
    if (!product) throw new Error(`Product "${productId}" not found.`);

    const allocationMethod = params.method || (product.valuationMethod as "FEFO" | "FIFO") || "FEFO";
    const now = new Date();

    let activeBatches: any[] = [];

    if (allocationMethod === "Manual" && params.manualBatchId) {
      const b = await db.inventoryBatch.findFirst({
        where: { id: params.manualBatchId, warehouseId, productId, status: "Active" },
      });
      if (!b) throw new Error("Selected manual batch is inactive or invalid.");
      if (b.expiryDate && new Date(b.expiryDate) < now) {
        throw new Error(`Manual batch "${b.batchNumber}" has expired on ${new Date(b.expiryDate).toLocaleDateString()}. Sales prohibited.`);
      }
      activeBatches = [b];
    } else if (allocationMethod === "FEFO") {
      activeBatches = await db.inventoryBatch.findMany({
        where: {
          productId,
          warehouseId,
          status: "Active",
          isRecalled: false,
          quantityAvailable: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
        },
        orderBy: [{ expiryDate: "asc" }, { receivedDate: "asc" }],
      });
    } else {
      // FIFO
      activeBatches = await db.inventoryBatch.findMany({
        where: {
          productId,
          warehouseId,
          status: "Active",
          isRecalled: false,
          quantityAvailable: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
        },
        orderBy: [{ receivedDate: "asc" }, { createdAt: "asc" }],
      });
    }

    const totalAvailable = activeBatches.reduce((sum, b) => sum + b.quantityAvailable, 0);
    if (totalAvailable < quantityRequested) {
      throw new Error(`Insufficient available batch stock for product "${product.name}". Requested: ${quantityRequested}, Available: ${totalAvailable}.`);
    }

    let remainingNeeded = quantityRequested;
    const allocations: Array<{
      batchId: string;
      batchNumber: string;
      quantityAllocated: number;
      unitCost: number;
      sellingPrice: number;
      expiryDate: Date | null;
    }> = [];

    for (const batch of activeBatches) {
      if (remainingNeeded <= 0) break;

      const take = Math.min(batch.quantityAvailable, remainingNeeded);
      allocations.push({
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        quantityAllocated: take,
        unitCost: Number(batch.unitCost || 0),
        sellingPrice: Number(batch.sellingPrice || 0),
        expiryDate: batch.expiryDate,
      });

      remainingNeeded -= take;
    }

    return {
      method: allocationMethod,
      totalAllocated: quantityRequested,
      allocations,
    };
  }

  /**
   * Reserve stock for pending sales orders or POS bills.
   */
  static async reserveStock(productId: string, warehouseId: string, quantity: number, batchId?: string, tx?: any) {
    const db = tx || prisma;
    if (quantity <= 0) throw new Error("Reserve quantity must be positive.");

    let targetBatch = batchId
      ? await db.inventoryBatch.findUnique({ where: { id: batchId } })
      : await db.inventoryBatch.findFirst({
          where: { productId, warehouseId, status: "Active", quantityAvailable: { gte: quantity } },
          orderBy: { quantityAvailable: "desc" },
        });

    if (!targetBatch || targetBatch.quantityAvailable < quantity) {
      throw new Error("Insufficient unreserved batch quantity to reserve stock.");
    }

    const updatedBatch = await db.inventoryBatch.update({
      where: { id: targetBatch.id },
      data: {
        quantityAvailable: { decrement: quantity },
        quantityReserved: { increment: quantity },
      },
    });

    await syncInventory(productId, warehouseId, db);
    return updatedBatch;
  }

  /**
   * Release reserved stock back to available stock.
   */
  static async releaseStock(productId: string, warehouseId: string, quantity: number, batchId?: string, tx?: any) {
    const db = tx || prisma;
    if (quantity <= 0) throw new Error("Release quantity must be positive.");

    let targetBatch = batchId
      ? await db.inventoryBatch.findUnique({ where: { id: batchId } })
      : await db.inventoryBatch.findFirst({
          where: { productId, warehouseId, quantityReserved: { gte: quantity } },
        });

    if (!targetBatch) {
      throw new Error("No reserved batch found to release stock from.");
    }

    const releaseAmount = Math.min(targetBatch.quantityReserved, quantity);

    const updatedBatch = await db.inventoryBatch.update({
      where: { id: targetBatch.id },
      data: {
        quantityAvailable: { increment: releaseAmount },
        quantityReserved: { decrement: releaseAmount },
      },
    });

    await syncInventory(productId, warehouseId, db);
    return updatedBatch;
  }

  /**
   * Perform Inventory Adjustment (Increase, Decrease, Damage, Expiry, Manual Correction).
   */
  static async adjustInventory(params: InventoryAdjustmentParams) {
    const { storeId, userId, productId, warehouseId, adjustmentType, quantity, reason, remarks } = params;

    if (quantity <= 0) throw new Error("Adjustment quantity must be greater than zero.");

    return prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) throw new Error("Product not found.");

      const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId } });
      if (!warehouse) throw new Error("Warehouse not found.");

      let targetBatch: any = null;
      if (params.batchId) {
        targetBatch = await tx.inventoryBatch.findUnique({ where: { id: params.batchId } });
      } else {
        targetBatch = await tx.inventoryBatch.findFirst({
          where: { productId, warehouseId, status: "Active" },
          orderBy: { createdAt: "desc" },
        });
      }

      // If no batch exists and it's an Increase, auto create a batch
      if (!targetBatch && (adjustmentType === "Increase" || adjustmentType === "Stock Count")) {
        const batchNumber = `ADJ-${Date.now().toString().slice(-6)}`;
        targetBatch = await tx.inventoryBatch.create({
          data: {
            productId,
            warehouseId,
            batchNumber,
            quantityReceived: quantity,
            quantityAvailable: quantity,
            unitCost: product.purchasePrice,
            sellingPrice: product.sellingPrice,
            status: "Active",
          },
        });
      }

      if (!targetBatch) throw new Error("No active batch available for inventory adjustment.");

      const unitCost = Number(targetBatch.unitCost || product.purchasePrice || 0);
      const adjustmentValue = quantity * unitCost;

      let netQuantityDelta = 0; // Positive for addition, negative for reduction
      let movementType: any = "Manual Correction";

      if (adjustmentType === "Increase") {
        netQuantityDelta = quantity;
        movementType = "Adjustment Increase";

        await tx.inventoryBatch.update({
          where: { id: targetBatch.id },
          data: { quantityAvailable: { increment: quantity } },
        });
      } else if (adjustmentType === "Decrease") {
        if (targetBatch.quantityAvailable < quantity) {
          throw new Error(`Cannot decrease ${quantity} units. Available batch stock is only ${targetBatch.quantityAvailable}.`);
        }
        netQuantityDelta = -quantity;
        movementType = "Adjustment Decrease";

        await tx.inventoryBatch.update({
          where: { id: targetBatch.id },
          data: { quantityAvailable: { decrement: quantity } },
        });
      } else if (adjustmentType === "Damage") {
        if (targetBatch.quantityAvailable < quantity) {
          throw new Error(`Cannot record ${quantity} damaged units. Available batch stock is only ${targetBatch.quantityAvailable}.`);
        }
        netQuantityDelta = -quantity;
        movementType = "Damage";

        await tx.inventoryBatch.update({
          where: { id: targetBatch.id },
          data: {
            quantityAvailable: { decrement: quantity },
            quantityDamaged: { increment: quantity },
          },
        });
      } else if (adjustmentType === "Expiry") {
        if (targetBatch.quantityAvailable < quantity) {
          throw new Error(`Cannot record ${quantity} expired units. Available batch stock is only ${targetBatch.quantityAvailable}.`);
        }
        netQuantityDelta = -quantity;
        movementType = "Expired";

        await tx.inventoryBatch.update({
          where: { id: targetBatch.id },
          data: {
            quantityAvailable: { decrement: quantity },
            status: targetBatch.quantityAvailable <= quantity ? "Expired" : targetBatch.status,
          },
        });
      } else if (adjustmentType === "Stock Count") {
        const currentBatchStock = targetBatch.quantityAvailable;
        netQuantityDelta = quantity - currentBatchStock;
        movementType = "Stock Count";

        await tx.inventoryBatch.update({
          where: { id: targetBatch.id },
          data: { quantityAvailable: Math.max(0, quantity) },
        });
      }

      // Record Stock Movement
      await recordStockMovement({
        productId,
        warehouseId,
        userId,
        movementType,
        referenceType: "Adjustment",
        referenceId: targetBatch.id,
        quantity: netQuantityDelta,
        unitCost,
        remarks: `Adjustment (${adjustmentType}): ${reason}${remarks ? ` - ${remarks}` : ""}`,
        tx,
      });

      // Sync Inventory Record
      await syncInventory(productId, warehouseId, tx);

      // Create InventoryAdjustment record in DB for reporting
      const user = await tx.user.findUnique({ where: { id: userId } });
      const currentInv = await tx.inventory.findFirst({ where: { productId, warehouseId } });
      const currentStock = currentInv?.currentStock || 0;

      const adjustmentNo = `ADJ-${Date.now().toString().slice(-6)}`;
      await tx.inventoryAdjustment.create({
        data: {
          adjustmentNo,
          warehouseId,
          productId,
          requestedById: userId,
          requestedByName: user?.name || "User",
          approvedById: userId,
          approvedByName: user?.name || "User",
          adjustmentType,
          reason,
          remarks: remarks || null,
          oldQuantity: currentStock - netQuantityDelta,
          adjustmentQuantity: netQuantityDelta,
          newQuantity: currentStock,
          unitCost,
          totalValue: adjustmentValue,
          status: "Approved",
        },
      });

      // GL Accounting Entry:
      // If Increase: Debit Inventory Asset 1200, Credit Other Income / Adjustment Gain 4900
      // If Decrease/Damage/Expiry: Debit Inventory Waste Expense 5800, Credit Inventory Asset 1200
      if (adjustmentValue > 0) {
        const isGain = netQuantityDelta > 0;
        const voucherNumber = `ADJ-${Date.now().toString().slice(-6)}`;

        await postVoucherTransaction({
          storeId,
          userId,
          voucherNumber,
          voucherType: "Inventory Adjustment",
          referenceType: "Adjustment",
          referenceId: targetBatch.id,
          transactionDate: new Date(),
          warehouseId,
          description: `Inventory Adjustment (${adjustmentType}): ${product.name} - ${reason}`,
          lines: isGain
            ? [
                { accountCode: ACCOUNT_CODES.INVENTORY_ASSET, debit: adjustmentValue, credit: 0, description: "Inventory Increase" },
                { accountCode: ACCOUNT_CODES.SALES_REVENUE, debit: 0, credit: adjustmentValue, description: "Stock Adjustment Gain" },
              ]
            : [
                { accountCode: ACCOUNT_CODES.PURCHASE_EXPENSE_COGS, debit: adjustmentValue, credit: 0, description: "Inventory Waste/Shrinkage Expense" },
                { accountCode: ACCOUNT_CODES.INVENTORY_ASSET, debit: 0, credit: adjustmentValue, description: "Inventory Decrease" },
              ],
          tx,
        });
      }

      // Audit Log
      await createAuditLog({
        userId,
        module: "Inventory Adjustment",
        action: adjustmentType,
        description: `${adjustmentType} of ${quantity} units for "${product.name}" in ${warehouse.name}`,
        referenceId: targetBatch.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId,
        userId,
        title: `Inventory Adjustment (${adjustmentType})`,
        message: `Adjusted ${quantity} unit(s) of ${product.name}. Reason: ${reason}`,
        type: netQuantityDelta < 0 ? "warning" : "info",
        module: "Inventory",
        referenceId: targetBatch.id,
      });

      return {
        success: true,
        productId,
        warehouseId,
        adjustmentType,
        netQuantityDelta,
        adjustmentValue,
      };
    });
  }

  /**
   * Compute real-time Inventory Valuation across all products and warehouses.
   */
  static async getInventoryValuation(storeId: string, warehouseId?: string) {
    const where: any = { storeId };
    if (warehouseId) where.id = warehouseId;

    const [inventories, batches] = await Promise.all([
      prisma.inventory.findMany({
        where: warehouseId ? { warehouseId } : {},
        include: {
          product: { select: { id: true, name: true, sku: true, purchasePrice: true, sellingPrice: true, minStock: true, category: { select: { name: true } } } },
          warehouse: { select: { id: true, name: true } },
        },
      }),
      prisma.inventoryBatch.findMany({
        where: {
          status: "Active",
          isRecalled: false,
          ...(warehouseId ? { warehouseId } : {}),
        },
      }),
    ]);

    const productMap = new Map<string, any>();

    for (const inv of inventories) {
      if (!inv.product) continue;
      const key = `${inv.productId}-${inv.warehouseId}`;
      const matchingBatches = batches.filter((b) => b.productId === inv.productId && b.warehouseId === inv.warehouseId);
      const totalAvailableBatchQty = matchingBatches.reduce((sum, b) => sum + b.quantityAvailable, 0);
      const totalBatchValue = matchingBatches.reduce((sum, b) => sum + b.quantityAvailable * Number(b.unitCost || 0), 0);

      const effectiveQty = Math.max(0, inv.currentStock || totalAvailableBatchQty);
      const effectiveValue = totalBatchValue > 0 ? totalBatchValue : effectiveQty * Number(inv.product.purchasePrice || 0);
      const avgCost = effectiveQty > 0 ? effectiveValue / effectiveQty : Number(inv.product.purchasePrice || 0);

      productMap.set(key, {
        productId: inv.product.id,
        productName: inv.product.name,
        sku: inv.product.sku,
        category: inv.product.category?.name || "Uncategorized",
        warehouseId: inv.warehouse.id,
        warehouseName: inv.warehouse.name,
        currentStock: effectiveQty,
        minStock: inv.product.minStock || 10,
        averageUnitCost: Number(avgCost.toFixed(2)),
        lastPurchasePrice: Number(inv.product.purchasePrice || 0),
        totalValuation: Number(effectiveValue.toFixed(2)),
        status: effectiveQty <= 0 ? "Out of Stock" : effectiveQty <= (inv.product.minStock || 10) ? "Low Stock" : "In Stock",
      });
    }

    const valuationList = Array.from(productMap.values());
    const totalStoreInventoryValue = valuationList.reduce((sum, item) => sum + item.totalValuation, 0);
    const totalStockQuantity = valuationList.reduce((sum, item) => sum + item.currentStock, 0);

    return {
      totalValuation: Number(totalStoreInventoryValue.toFixed(2)),
      totalItems: valuationList.length,
      totalQuantity: totalStockQuantity,
      items: valuationList,
    };
  }

  /**
   * Generate Reorder Suggestions when stock <= minStock.
   */
  static async getReorderSuggestions(storeId: string, warehouseId?: string) {
    const valuation = await this.getInventoryValuation(storeId, warehouseId);
    const lowStockItems = valuation.items.filter((item) => item.currentStock <= item.minStock);

    const reorderSuggestions = lowStockItems.map((item) => {
      const suggestedQty = Math.max(20, item.minStock * 3 - item.currentStock);
      const estimatedCost = suggestedQty * item.lastPurchasePrice;

      return {
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        warehouseName: item.warehouseName,
        currentStock: item.currentStock,
        minStock: item.minStock,
        suggestedReorderQuantity: suggestedQty,
        lastPurchasePrice: item.lastPurchasePrice,
        estimatedTotalCost: Number(estimatedCost.toFixed(2)),
        priority: item.currentStock === 0 ? "Critical (Out of Stock)" : "High",
      };
    });

    return {
      reorderCount: reorderSuggestions.length,
      criticalCount: reorderSuggestions.filter((r) => r.currentStock === 0).length,
      totalEstimatedBudget: reorderSuggestions.reduce((sum, r) => sum + r.estimatedTotalCost, 0),
      suggestions: reorderSuggestions,
    };
  }

  /**
   * Detect Expired & Near-Expiry Batches (configurable threshold, default 30 days).
   */
  static async getExpiryAlerts(storeId: string, daysThreshold = 30) {
    const now = new Date();
    const thresholdDate = new Date();
    thresholdDate.setDate(now.getDate() + daysThreshold);

    const batches = await prisma.inventoryBatch.findMany({
      where: {
        status: { notIn: ["Sold Out", "Recalled"] },
        quantityAvailable: { gt: 0 },
        expiryDate: { not: null },
      },
      include: {
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true } },
        supplier: { select: { name: true } },
      },
      orderBy: { expiryDate: "asc" },
    });

    const expiredBatches: any[] = [];
    const nearExpiryBatches: any[] = [];

    for (const b of batches) {
      if (!b.expiryDate) continue;
      const exp = new Date(b.expiryDate);

      const record = {
        batchId: b.id,
        batchNumber: b.batchNumber,
        productName: b.product?.name,
        sku: b.product?.sku,
        warehouseName: b.warehouse?.name,
        supplierName: b.supplier?.name || "Direct Supplier",
        quantityAvailable: b.quantityAvailable,
        unitCost: Number(b.unitCost || 0),
        totalValue: Number((b.quantityAvailable * Number(b.unitCost || 0)).toFixed(2)),
        expiryDate: exp.toISOString().split("T")[0],
        daysRemaining: Math.ceil((exp.getTime() - now.getTime()) / 86400000),
      };

      if (exp < now) {
        expiredBatches.push(record);
      } else if (exp <= thresholdDate) {
        nearExpiryBatches.push(record);
      }
    }

    return {
      expiredCount: expiredBatches.length,
      nearExpiryCount: nearExpiryBatches.length,
      expiredTotalValue: expiredBatches.reduce((sum, b) => sum + b.totalValue, 0),
      nearExpiryTotalValue: nearExpiryBatches.reduce((sum, b) => sum + b.totalValue, 0),
      expiredBatches,
      nearExpiryBatches,
    };
  }
}
