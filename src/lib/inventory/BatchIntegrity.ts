import { prisma } from "@/lib/prisma";

export interface BatchIntegrityResult {
  isValid: boolean;
  batch?: any;
  productBatchId?: string;
  errors: string[];
}

export async function validateBatchIntegrity(
  inventoryBatchId: string,
  expectedProductId: string,
  expectedWarehouseId: string,
  requestedQuantity: number = 1,
  tx?: any
): Promise<BatchIntegrityResult> {
  const db = tx ?? prisma;
  const errors: string[] = [];

  // 1. Fetch InventoryBatch
  const batch = await db.inventoryBatch.findUnique({
    where: { id: inventoryBatchId },
  });

  if (!batch) {
    errors.push(`InventoryBatch with ID "${inventoryBatchId}" does not exist.`);
    return { isValid: false, errors };
  }

  // 2. Validate Product Ownership
  if (batch.productId !== expectedProductId) {
    errors.push(`Batch "${batch.batchNumber}" belongs to Product "${batch.productId}", not expected Product "${expectedProductId}".`);
  }

  // 3. Validate Warehouse Ownership
  if (batch.warehouseId !== expectedWarehouseId) {
    errors.push(`Batch "${batch.batchNumber}" is located in Warehouse "${batch.warehouseId}", not expected Warehouse "${expectedWarehouseId}".`);
  }

  // 4. Validate Batch Status & Recall Flag
  if (batch.isRecalled || batch.status === "Recalled") {
    errors.push(`Batch "${batch.batchNumber}" is flagged as Recalled.`);
  }

  if (batch.status === "Expired" || batch.status === "Disposed") {
    errors.push(`Batch "${batch.batchNumber}" status is "${batch.status}".`);
  }

  // 5. Expiry Date Check
  if (batch.expiryDate && new Date(batch.expiryDate) < new Date()) {
    errors.push(`Batch "${batch.batchNumber}" expired on ${new Date(batch.expiryDate).toISOString().split("T")[0]}.`);
  }

  // 6. Available Quantity Check
  if (batch.quantityAvailable < requestedQuantity) {
    errors.push(`Batch "${batch.batchNumber}" has insufficient stock. Available: ${batch.quantityAvailable}, Requested: ${requestedQuantity}.`);
  }

  // 7. Resolve ProductBatch FK for SaleItem referential integrity
  let productBatchId: string | undefined;
  if (errors.length === 0) {
    let pb = await db.productBatch.findUnique({
      where: { productId_batchNumber: { productId: expectedProductId, batchNumber: batch.batchNumber } },
    });

    if (!pb) {
      pb = await db.productBatch.create({
        data: {
          productId: expectedProductId,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate,
          manufacturedDate: batch.manufacturingDate,
          status: "Active",
        },
      });
    }
    productBatchId = pb.id;
  }

  return {
    isValid: errors.length === 0,
    batch,
    productBatchId,
    errors,
  };
}
