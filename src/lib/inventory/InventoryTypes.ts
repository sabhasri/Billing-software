export type ValuationMethod = "FEFO" | "FIFO" | "LIFO" | "AVCO";

export type MovementType =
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

export interface BatchAllocationItem {
  inventoryBatchId: string;
  productBatchId: string;
  batchNumber: string;
  allocatedQuantity: number;
  unitCost: number;
  sellingPrice: number;
  expiryDate?: Date | null;
}

export interface BatchAllocationResult {
  isFullyAllocated: boolean;
  requestedQuantity: number;
  totalAllocatedQuantity: number;
  allocations: BatchAllocationItem[];
  shortageQuantity: number;
  errors: string[];
}

export interface InventoryOperationParams {
  storeId: string;
  warehouseId: string;
  userId: string;
  items: Array<{
    productId: string;
    quantity: number;
    unitCost?: number;
    sellingPrice?: number;
    batchNumber?: string;
    expiryDate?: Date;
  }>;
  referenceType?: string;
  referenceId?: string;
  remarks?: string;
  tx?: any;
}

export interface InventoryOperationResult {
  success: boolean;
  invoiceOrRefNumber?: string;
  allocationsPerItem?: Record<string, BatchAllocationItem[]>;
  totalValueProcessed: number;
  errors?: string[];
  details?: any;
}
