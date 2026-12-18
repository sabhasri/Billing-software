import { syncInventory as syncInventoryCore } from "@/lib/inventorySync";

/**
 * Enterprise Inventory Synchronization helper.
 * Enforces: Inventory.currentStock = SUM(InventoryBatch.quantityAvailable)
 * and repairs any stock discrepancies automatically.
 */
export async function syncInventory(productId: string, warehouseId: string, tx?: any): Promise<number> {
  return syncInventoryCore(productId, warehouseId, tx);
}
