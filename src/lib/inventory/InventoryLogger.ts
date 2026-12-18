/**
 * Central Logger for Inventory Engine validation, allocation, deduction, and repair debugging.
 */
export class InventoryLogger {
  static info(module: string, message: string, data?: any) {
    console.log(`[INVENTORY ENGINE :: ${module}] ${message}`, data ? JSON.stringify(data, null, 2) : "");
  }

  static warn(module: string, message: string, data?: any) {
    console.warn(`[INVENTORY ENGINE WARNING :: ${module}] ${message}`, data ? JSON.stringify(data, null, 2) : "");
  }

  static error(module: string, message: string, error?: any) {
    console.error(`[INVENTORY ENGINE ERROR :: ${module}] ${message}`, error ? error.message || error : "");
  }

  static logAllocation(productId: string, requested: number, allocations: any[]) {
    console.log(`[INVENTORY ENGINE :: ALLOCATION] Product: ${productId}, Requested: ${requested}`);
    console.log(
      `[ALLOCATION BREAKDOWN]:`,
      allocations.map((a) => ({
        batchNumber: a.batchNumber,
        allocatedQuantity: a.allocatedQuantity,
        unitCost: a.unitCost,
        productBatchId: a.productBatchId,
      }))
    );
  }
}
