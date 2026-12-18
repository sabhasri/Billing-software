// An item billed from an unknown barcode and not saved to Products. A bill line has to point to
// a product, so a hidden record is made: status "Deleted" keeps it out of billing and product
// lists, while the bill and receipt can still show its name. It has no stock and no cost.
import { randomUUID } from "crypto";

export const UNSAVED_SKU_PREFIX = "ITEM-NS-";

// Receipts show no SKU for an unsaved item: its code is only for BillMaster's own use.
export function shownSku(sku: string) {
  return sku.startsWith(UNSAVED_SKU_PREFIX) ? "" : sku;
}

export function isUnsavedProduct(p: { sku: string; status: string }) {
  return p.status === "Deleted" && p.sku.startsWith(UNSAVED_SKU_PREFIX);
}

// Add to a product `where` that would otherwise count deleted products.
export const EXCEPT_UNSAVED = { NOT: { sku: { startsWith: UNSAVED_SKU_PREFIX }, status: "Deleted" } };

export async function createUnsavedProduct(
  tx: any,
  input: { storeId: string; userId: string; name: string; barcode: string; price: number; gstRate: number }
) {
  const category =
    (await tx.category.findFirst({
      where: { storeId: input.storeId, name: { equals: "General", mode: "insensitive" } },
    })) ||
    (await tx.category.findFirst({ where: { storeId: input.storeId } })) ||
    (await tx.category.create({ data: { storeId: input.storeId, name: "General" } }));

  return tx.product.create({
    data: {
      storeId: input.storeId,
      categoryId: category.id,
      name: input.name,
      sku: UNSAVED_SKU_PREFIX + randomUUID().slice(0, 8).toUpperCase(),
      brand: "Generic",
      purchasePrice: 0,
      sellingPrice: input.price,
      mrp: null,
      gstRate: input.gstRate,
      taxPercentage: input.gstRate,
      minStock: 0,
      reorderLevel: 0,
      status: "Deleted",
      trackBatch: false,
      trackExpiry: false,
      description: `Unsaved item billed from barcode ${input.barcode}`,
      createdBy: input.userId,
      updatedBy: input.userId,
    },
  });
}

/** Unsaved items have no stock, so returns must not put them into stock. */
export async function stockTrackedOnly<T extends { productId: string }>(tx: any, items: T[]): Promise<T[]> {
  const unsaved = await tx.product.findMany({
    where: {
      id: { in: items.map(i => i.productId) },
      status: "Deleted",
      sku: { startsWith: UNSAVED_SKU_PREFIX },
    },
    select: { id: true },
  });
  const skip = new Set(unsaved.map((p: { id: string }) => p.id));
  return items.filter(i => !skip.has(i.productId));
}
