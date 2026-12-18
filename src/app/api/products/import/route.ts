import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { ProductEngine } from "@/lib/products/ProductEngine";
import { assertBarcodeFree } from "@/lib/barcode/lookup";

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("products.import");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store;

    const body = await req.json();
    const rows = Array.isArray(body.rows) ? body.rows : [];

    if (rows.length === 0) {
      return NextResponse.json({ error: "No product data rows provided for import" }, { status: 400 });
    }

    let importedCount = 0;
    let updatedCount = 0;
    const errors: string[] = [];

    const defaultWh =
      (await prisma.warehouse.findFirst({ where: { storeId: store.id, isDefault: true } })) ||
      (await prisma.warehouse.findFirst({ where: { storeId: store.id } }));

    for (let index = 0; index < rows.length; index++) {
      const row = rows[index];
      const rowNum = index + 1;

      try {
        const name = String(row.name || row["Product Name"] || "").trim();
        if (!name) {
          errors.push(`Row ${rowNum}: Product Name is required`);
          continue;
        }

        let sku = String(row.sku || row.SKU || "").trim().toUpperCase();
        if (!sku) {
          sku = `SKU-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
        }

        let barcode = String(row.barcode || row.Barcode || "").trim();
        if (!barcode) {
          barcode = `890${Date.now().toString().slice(-8)}${Math.floor(10 + Math.random() * 90)}`;
        }

        const categoryName = String(row.category || row.Category || "General").trim();
        const brand = String(row.brand || row.Brand || "Generic").trim();
        const unit = String(row.unit || row.Unit || "Piece").trim();

        const purchasePrice = parseFloat(row.purchasePrice || row["Purchase Price"] || "0") || 0;
        const sellingPrice = parseFloat(row.sellingPrice || row["Selling Price"] || "0") || 0;
        const stock = parseInt(row.stock || row.Stock || "0", 10) || 0;
        const status = String(row.status || row.Status || "Active").trim();

        if (sellingPrice < purchasePrice) {
          errors.push(`Row ${rowNum} (${name}): Selling Price (${sellingPrice}) cannot be less than Purchase Price (${purchasePrice})`);
          continue;
        }

        // Find or create Category
        let cat = await prisma.category.findFirst({
          where: { storeId: store.id, name: { equals: categoryName, mode: "insensitive" } },
        });
        if (!cat) {
          cat = await prisma.category.create({
            data: { storeId: store.id, name: categoryName, status: "Active" },
          });
        }

        // Check if product exists by SKU
        const existing = await prisma.product.findFirst({
          where: { storeId: store.id, sku, status: { not: "Deleted" } },
        });

        if (existing) {
          await prisma.$transaction(async tx => {
            if (barcode !== existing.barcode) await assertBarcodeFree(tx, store.id, barcode, existing.id);
            await tx.product.update({
              where: { id: existing.id },
              data: {
                name,
                barcode,
                categoryId: cat.id,
                brand,
                unit,
                purchasePrice,
                sellingPrice,
                mrp: Math.max(sellingPrice, Number(existing.mrp || 0)),
                status: status === "Inactive" ? "Inactive" : "Active",
                updatedBy: user.name,
              },
            });
          });
          updatedCount++;
        } else {
          await ProductEngine.createProduct({
            storeId: store.id,
            userId: user.id,
            userName: user.name,
            name,
            sku,
            barcode,
            brand,
            categoryId: cat.id,
            warehouseId: defaultWh?.id || null,
            unit,
            purchasePrice,
            sellingPrice,
            mrp: sellingPrice,
            openingStock: stock,
            status: status === "Inactive" ? "Inactive" : "Active",
          });
          importedCount++;
        }
      } catch (rowErr: any) {
        errors.push(`Row ${rowNum}: ${rowErr?.message || String(rowErr)}`);
      }
    }

    await createAuditLog({
      userId: user.id,
      module: "Products",
      action: "Import Product",
      description: `Bulk imported products: ${importedCount} created, ${updatedCount} updated, ${errors.length} errors`,
    });

    return NextResponse.json({
      success: true,
      totalRows: rows.length,
      importedCount,
      updatedCount,
      errors,
    });
  } catch (error: any) {
    console.error("POST /api/products/import error:", error);
    return NextResponse.json({ error: "Failed to import products: " + (error?.message || String(error)) }, { status: 500 });
  }
}
