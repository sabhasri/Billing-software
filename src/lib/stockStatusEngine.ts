import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";

export type StockStatus = "In Stock" | "Low Stock" | "Critical Stock" | "Out of Stock" | "Overstock";

export function calculateStockStatus(currentStock: number, minStock: number, reorderLevel: number, maxStock: number): StockStatus {
  if (currentStock === 0) return "Out of Stock";
  if (currentStock <= minStock) return "Critical Stock";
  if (currentStock <= reorderLevel) return "Low Stock";
  if (maxStock > 0 && currentStock > maxStock) return "Overstock";
  return "In Stock";
}

export async function updateProductStockStatus(productId: string, currentStock: number, userId?: string, tx?: any) {
  const db = tx || prisma;

  const product = await db.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      name: true,
      sku: true,
      minStock: true,
      reorderLevel: true,
      maximumStock: true,
      stockStatus: true,
      autoReorder: true,
      preferredSupplierId: true,
      reorderQuantity: true,
      warehouseId: true,
      storeId: true,
    },
  });

  if (!product) return null;

  const newStatus = calculateStockStatus(
    currentStock,
    product.minStock || 10,
    product.reorderLevel || 10,
    product.maximumStock || 100
  );

  const statusChanged = product.stockStatus !== newStatus;

  // Update product stock status
  const updatedProduct = await db.product.update({
    where: { id: productId },
    data: { stockStatus: newStatus },
  });

  // Log Audit Alert if status escalated to Low/Critical/Out of Stock
  if (statusChanged && (newStatus === "Low Stock" || newStatus === "Critical Stock" || newStatus === "Out of Stock")) {
    if (userId) {
      createAuditLog({
        userId,
        module: "Inventory",
        action: newStatus === "Out of Stock" ? "Out of Stock" : newStatus === "Critical Stock" ? "Critical Alert" : "Low Stock Alert Generated",
        description: `Product "${product.name}" (SKU: ${product.sku}) status changed to "${newStatus}". Current stock: ${currentStock}`,
        referenceId: product.id,
        tx,
      }).catch((e) => console.error("Audit log error:", e));
    }
  }

  // AUTO-REORDER EXECUTION: If autoReorder = true AND stock <= reorderLevel, draft PO
  if (product.autoReorder && (newStatus === "Low Stock" || newStatus === "Critical Stock" || newStatus === "Out of Stock")) {
    try {
      const existingDraftPO = await db.purchaseOrder.findFirst({
        where: {
          status: "Draft",
          items: { some: { productId: product.id } },
        },
      });

      if (!existingDraftPO && product.preferredSupplierId) {
        const poNumber = `PO-AUTO-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
        const reorderQty = product.reorderQuantity || 50;

        let whId = product.warehouseId;
        if (!whId) {
          const defaultWh = await db.warehouse.findFirst({ where: { storeId: product.storeId, isDefault: true } });
          whId = defaultWh ? defaultWh.id : (await db.warehouse.findFirst({ where: { storeId: product.storeId } }))?.id;
        }

        if (whId) {
          await db.purchaseOrder.create({
            data: {
              poNumber,
              supplierId: product.preferredSupplierId,
              warehouseId: whId,
              status: "Draft",
              subtotal: 0,
              cgst: 0,
              sgst: 0,
              total: 0,
              items: {
                create: [
                  {
                    productId: product.id,
                    quantity: reorderQty,
                    purchasePrice: 0,
                    gstRate: 0,
                    total: 0,
                  },
                ],
              },
            },
          });

          await db.product.update({
            where: { id: product.id },
            data: { lastReorderDate: new Date() },
          });

          if (userId) {
            createAuditLog({
              userId,
              module: "Purchases",
              action: "Purchase Draft Generated",
              description: `Auto-generated Purchase Order draft #${poNumber} for product "${product.name}" (Qty: ${reorderQty})`,
              referenceId: product.id,
              tx,
            }).catch((e) => console.error("Audit log error:", e));
          }
        }
      }
    } catch (err) {
      console.error("Auto reorder error for product:", product.id, err);
    }
  }

  return updatedProduct;
}
