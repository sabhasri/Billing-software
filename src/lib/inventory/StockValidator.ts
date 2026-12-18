import { prisma } from "@/lib/prisma";
import { syncInventory } from "@/lib/inventorySync";

export interface StockValidationResult {
  isValid: boolean;
  product?: any;
  warehouse?: any;
  inventoryCurrentStock: number;
  totalBatchStock: number;
  availableBatches: any[];
  errors: string[];
  details?: any;
}

export async function validateStockAvailability(
  productId: string,
  warehouseId: string,
  requestedQuantity: number,
  tx?: any
): Promise<StockValidationResult> {
  const db = tx ?? prisma;
  const errors: string[] = [];

  // 1. Verify Product existence
  const product = await db.product.findUnique({
    where: { id: productId },
  });
  if (!product) {
    errors.push(`Product with ID "${productId}" does not exist.`);
    return {
      isValid: false,
      inventoryCurrentStock: 0,
      totalBatchStock: 0,
      availableBatches: [],
      errors,
    };
  }

  // 2. Verify Warehouse existence
  const warehouse = await db.warehouse.findUnique({
    where: { id: warehouseId },
  });
  if (!warehouse) {
    errors.push(`Warehouse with ID "${warehouseId}" does not exist.`);
    return {
      isValid: false,
      product,
      inventoryCurrentStock: 0,
      totalBatchStock: 0,
      availableBatches: [],
      errors,
    };
  }

  // 3. Auto-sync & check Inventory record and duplicate inventory records check
  const invRecords = await db.inventory.findMany({
    where: { productId, warehouseId },
  });

  if (invRecords.length > 1) {
    console.warn(`[DUPLICATE INVENTORY WARNING] Product "${product.sku}" has ${invRecords.length} duplicate Inventory records in Warehouse "${warehouse.name}". Auto-cleaning duplicates...`);
    // Retain first record and delete extra duplicates
    const [primary, ...duplicates] = invRecords;
    for (const dup of duplicates) {
      await db.inventory.delete({ where: { id: dup.id } });
    }
  }

  // Auto-sync Inventory.currentStock to match SUM(InventoryBatch.quantityAvailable)
  const syncedStock = await syncInventory(productId, warehouseId, db);

  // 4. Fetch Active Inventory Batches
  const availableBatches = await db.inventoryBatch.findMany({
    where: {
      productId,
      warehouseId,
      isRecalled: false,
      quantityAvailable: { gt: 0 },
      status: { notIn: ["Recalled", "Expired", "Disposed"] },
    },
    orderBy: product.valuationMethod === "FEFO"
      ? [{ expiryDate: "asc" }, { receivedDate: "asc" }]
      : [{ receivedDate: "asc" }],
  });

  const totalBatchStock = availableBatches.reduce((acc: number, b: any) => acc + b.quantityAvailable, 0);

  // 5. Validation Rules
  if (requestedQuantity <= 0) {
    errors.push(`Requested quantity must be a positive integer. Provided: ${requestedQuantity}`);
  }

  if (availableBatches.length === 0) {
    errors.push(`Product "${product.name}" (${product.sku}) has no active inventory batch in warehouse "${warehouse.name}".`);
  }

  if (totalBatchStock < requestedQuantity) {
    errors.push(`Insufficient stock for Product "${product.name}" (${product.sku}). Available: ${totalBatchStock}, Requested: ${requestedQuantity}.`);
  }

  if (syncedStock < 0 || totalBatchStock < 0) {
    errors.push(`Negative stock detected for Product "${product.name}". Inventory: ${syncedStock}, Batches: ${totalBatchStock}.`);
  }

  const isValid = errors.length === 0;

  return {
    isValid,
    product,
    warehouse,
    inventoryCurrentStock: syncedStock,
    totalBatchStock,
    availableBatches,
    errors,
    details: {
      productId,
      productName: product.name,
      sku: product.sku,
      warehouseId,
      warehouseName: warehouse.name,
      inventoryCurrentStock: syncedStock,
      totalBatchStock,
      batchCount: availableBatches.length,
      batchQuantities: availableBatches.map((b: any) => ({
        batchNumber: b.batchNumber,
        available: b.quantityAvailable,
        expiryDate: b.expiryDate,
      })),
      requested: requestedQuantity,
      available: totalBatchStock,
    },
  };
}
