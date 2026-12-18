// Server side: who owns a barcode. `db` is the shared client or a transaction.
import { cleanCode, codeVariants, qrParts } from "./normalize";

// What the billing screen needs to know about a product.
export const POS_PRODUCT_INCLUDE = {
  category: { select: { name: true } },
  barcodes: { select: { code: true, packSize: true } },
  inventory: { select: { currentStock: true, warehouse: { select: { name: true } } } },
};

export function toPosProduct(p: any) {
  return {
    id: p.id,
    name: p.name,
    sku: p.sku,
    brand: p.brand || "",
    barcode: p.barcode || "",
    manufacturerBarcode: p.manufacturerBarcode || "",
    internalBarcode: p.internalBarcode || "",
    barcodes: p.barcodes,
    category: p.category?.name || "General",
    purchasePrice: Number(p.purchasePrice),
    sellingPrice: Number(p.sellingPrice),
    gstRate: Number(p.gstRate),
    stock: 0,
    minStock: p.minStock,
    unit: p.unit,
    status: p.status,
    imageUrl: p.imageUrl || null,
  };
}

export function stockByWarehouse(p: any): Record<string, number> {
  const stock: Record<string, number> = {};
  for (const row of p.inventory) {
    if (row.warehouse?.name) stock[row.warehouse.name] = row.currentStock;
  }
  return stock;
}

const insensitive = (values: string[]) => ({ in: values, mode: "insensitive" as const });

/** Search order: extra barcodes, barcode fields, SKU, BillMaster QR content. Exact matches only. */
export async function findByBarcode(
  db: any,
  storeId: string,
  raw: string
): Promise<{ product: any; packSize: number } | null> {
  const variants = codeVariants(raw);
  if (variants.length === 0) return null;
  const live = { storeId, status: { not: "Deleted" } };

  // The three places are searched at the same time (not one after another). The ORDER of preference
  // is unchanged: extra barcodes, then barcode fields, then SKU.
  const [row, byField, bySku] = await Promise.all([
    db.productBarcode.findFirst({
      where: { storeId, code: insensitive(variants), product: live },
      include: { product: { include: POS_PRODUCT_INCLUDE } },
    }),
    db.product.findFirst({
      where: {
        ...live,
        OR: [
          { barcode: insensitive(variants) },
          { manufacturerBarcode: insensitive(variants) },
          { internalBarcode: insensitive(variants) },
        ],
      },
      include: POS_PRODUCT_INCLUDE,
      orderBy: { createdAt: "asc" },
    }),
    db.product.findFirst({
      where: { ...live, OR: [{ sku: insensitive(variants) }] },
      include: POS_PRODUCT_INCLUDE,
      orderBy: { createdAt: "asc" },
    }),
  ]);
  if (row) return { product: row.product, packSize: row.packSize };
  if (byField) return { product: byField, packSize: 1 };
  if (bySku) return { product: bySku, packSize: 1 };

  const qr = qrParts(raw);
  const inner = qr.barcode || qr.sku;
  return inner && inner !== cleanCode(raw) ? findByBarcode(db, storeId, inner) : null;
}

/**
 * Must run inside a transaction. The lock makes two people saving the same barcode wait for
 * each other, so it can only ever belong to one product.
 */
export async function assertBarcodeFree(
  tx: any,
  storeId: string,
  code: string,
  ownProductId?: string
): Promise<void> {
  const variants = codeVariants(code);
  if (variants.length === 0) return;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`barcode:${storeId}`}))`;

  const others = {
    storeId,
    status: { not: "Deleted" },
    ...(ownProductId && { id: { not: ownProductId } }),
  };
  const row = await tx.productBarcode.findFirst({
    where: { storeId, code: insensitive(variants), product: others },
    include: { product: { select: { name: true } } },
  });
  const owner =
    row?.product ??
    (await tx.product.findFirst({
      where: {
        ...others,
        OR: [
          { barcode: insensitive(variants) },
          { manufacturerBarcode: insensitive(variants) },
          { internalBarcode: insensitive(variants) },
          { sku: insensitive(variants) },
        ],
      },
      select: { name: true },
    }));
  if (owner) throw new Error(`Barcode "${cleanCode(code)}" already belongs to "${owner.name}".`);
}

/** Adds one extra barcode to a product. Call inside a transaction. */
export async function addProductBarcode(
  tx: any,
  input: { storeId: string; productId: string; code: string; barcodeType: string; packSize: number; isPrimary?: boolean }
) {
  const code = cleanCode(input.code);
  if (!code) throw new Error("Barcode number is required.");
  await assertBarcodeFree(tx, input.storeId, code, input.productId);

  const existing = await tx.productBarcode.findFirst({
    where: { storeId: input.storeId, code: insensitive(codeVariants(code)) },
    include: { product: { select: { status: true } } },
  });
  if (existing) {
    if (existing.productId === input.productId) throw new Error("This product already has that barcode.");
    // Left behind by a deleted product, so it can be used again.
    await tx.productBarcode.delete({ where: { id: existing.id } });
  }
  return tx.productBarcode.create({ data: { ...input, code } });
}
