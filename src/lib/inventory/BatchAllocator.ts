import { prisma } from "@/lib/prisma";
import { BatchAllocationResult, BatchAllocationItem, ValuationMethod } from "./InventoryTypes";
import { InventoryLogger } from "./InventoryLogger";

export async function allocateBatches(
  productId: string,
  warehouseId: string,
  requestedQuantity: number,
  valuationMethod: ValuationMethod = "FEFO",
  tx?: any
): Promise<BatchAllocationResult> {
  const db = tx ?? prisma;
  const errors: string[] = [];

  // Order active batches according to FEFO or FIFO
  const orderBy: any =
    valuationMethod === "FEFO"
      ? [{ expiryDate: "asc" }, { receivedDate: "asc" }]
      : [{ receivedDate: "asc" }];

  const activeBatches = await db.inventoryBatch.findMany({
    where: {
      productId,
      warehouseId,
      isRecalled: false,
      quantityAvailable: { gt: 0 },
      status: { notIn: ["Recalled", "Expired", "Disposed"] },
    },
    orderBy,
  });

  if (activeBatches.length === 0) {
    errors.push("Product has no active inventory batch.");
    return {
      isFullyAllocated: false,
      requestedQuantity,
      totalAllocatedQuantity: 0,
      allocations: [],
      shortageQuantity: requestedQuantity,
      errors,
    };
  }

  let remainingToAllocate = requestedQuantity;
  const allocations: BatchAllocationItem[] = [];

  for (const invBatch of activeBatches) {
    if (remainingToAllocate <= 0) break;

    const allocQty = Math.min(invBatch.quantityAvailable, remainingToAllocate);

    // Resolve or create corresponding ProductBatch for strict FK referential integrity
    let pb = await db.productBatch.findUnique({
      where: { productId_batchNumber: { productId, batchNumber: invBatch.batchNumber } },
    });

    if (!pb) {
      pb = await db.productBatch.create({
        data: {
          productId,
          batchNumber: invBatch.batchNumber,
          expiryDate: invBatch.expiryDate,
          manufacturedDate: invBatch.manufacturingDate,
          status: "Active",
        },
      });
    }

    allocations.push({
      inventoryBatchId: invBatch.id,
      productBatchId: pb.id,
      batchNumber: invBatch.batchNumber,
      allocatedQuantity: allocQty,
      unitCost: Number(invBatch.unitCost || 0),
      sellingPrice: Number(invBatch.sellingPrice || 0),
      expiryDate: invBatch.expiryDate,
    });

    remainingToAllocate -= allocQty;
  }

  const totalAllocatedQuantity = requestedQuantity - remainingToAllocate;
  const isFullyAllocated = remainingToAllocate === 0;

  if (!isFullyAllocated) {
    errors.push(`Insufficient stock after ${valuationMethod} allocation. Shortage: ${remainingToAllocate}`);
  }

  InventoryLogger.logAllocation(productId, requestedQuantity, allocations);

  return {
    isFullyAllocated,
    requestedQuantity,
    totalAllocatedQuantity,
    allocations,
    shortageQuantity: remainingToAllocate,
    errors,
  };
}
