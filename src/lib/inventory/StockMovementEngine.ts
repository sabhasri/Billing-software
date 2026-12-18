import { recordStockMovement as recordStockMovementCore, CreateMovementParams } from "@/lib/stockMovement";

/**
 * Enterprise Stock Movement Engine.
 * Records immutable stock movement logs and triggers auto-sync for Inventory.currentStock.
 */
export async function recordStockMovement(params: CreateMovementParams) {
  return recordStockMovementCore(params);
}
