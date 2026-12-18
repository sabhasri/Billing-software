// "Save to Products" from the billing screen. Product, barcode and opening stock are saved
// together by ProductEngine, so either all of them are saved or none.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { ProductEngine } from "@/lib/products/ProductEngine";
import { POS_PRODUCT_INCLUDE, stockByWarehouse, toPosProduct } from "@/lib/barcode/lookup";
import { BARCODE_TYPES, cleanCode, type BarcodeType } from "@/lib/barcode/normalize";

const schema = z.object({
  code: z.string().min(1, "Barcode is required").max(200),
  barcodeType: z.enum(BARCODE_TYPES as [BarcodeType, ...BarcodeType[]]),
  packSize: z.number().int().min(1).max(10000).default(1),
  name: z.string().trim().min(1, "Product name is required").max(200),
  brand: z.string().max(100).optional(),
  sku: z.string().max(100).optional(),
  category: z.string().trim().min(1, "Category is required"),
  unit: z.string().trim().min(1, "Unit is required"),
  purchasePrice: z.number().min(0, "Purchase price cannot be negative"),
  sellingPrice: z.number().positive("Selling price must be more than zero"),
  gstRate: z.number().min(0).max(100),
  openingStock: z.number().int("Stock must be a whole number").min(0),
  warehouseId: z.string().min(1, "Warehouse is required"),
  batchNumber: z.string().max(100).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expiry date is not valid").optional(),
  imageUrl: z.string().max(500).optional(),
  description: z.string().max(300).optional(),
  // The printed MRP and where it and the details came from. "Verified" means the cashier confirmed it from the label.
  mrp: z.number().positive("MRP must be more than zero").max(1_000_000).optional(),
  mrpStatus: z.enum(["Verified", "Entered"]).optional(),
  mrpSource: z.string().max(80).optional(),
  dataSource: z.string().max(80).optional(),
  dataRetrievedAt: z.string().datetime().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("products.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const data = parsed.data;
    const code = cleanCode(data.code);
    if (!code) return NextResponse.json({ error: "Barcode is required" }, { status: 400 });
    if (data.mrp && data.sellingPrice > data.mrp) {
      return NextResponse.json({ error: `Selling price cannot be more than the MRP (₹${data.mrp}).` }, { status: 400 });
    }
    if (data.sellingPrice < data.purchasePrice) {
      return NextResponse.json({ error: "Selling price cannot be less than purchase price." }, { status: 400 });
    }
    const warehouse = await prisma.warehouse.findFirst({ where: { id: data.warehouseId, storeId: store.id } });
    if (!warehouse) return NextResponse.json({ error: "Warehouse not found." }, { status: 400 });

    const created = await ProductEngine.createProduct({
      storeId: store.id,
      userId: user.id,
      userName: user.name,
      name: data.name,
      sku: data.sku,
      barcode: code,
      barcodeType: data.barcodeType,
      barcodeSource: "Manufacturer",
      brand: data.brand,
      category: data.category,
      unit: data.unit,
      purchasePrice: data.purchasePrice,
      sellingPrice: data.sellingPrice,
      gstRate: data.gstRate,
      openingStock: data.openingStock,
      warehouseId: warehouse.id,
      batchNumber: data.batchNumber,
      expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
      imageUrl: data.imageUrl?.startsWith("https://") ? data.imageUrl : null,
      description: data.description,
      mrp: data.mrp,
      mrpStatus: data.mrp ? data.mrpStatus ?? "Entered" : null,
      mrpSource: data.mrp ? data.mrpSource ?? "Entered by cashier" : null,
      dataSource: data.dataSource ?? null,
      dataRetrievedAt: data.dataRetrievedAt ? new Date(data.dataRetrievedAt) : null,
      packSize: data.packSize,
    });

    const product = await prisma.product.findUniqueOrThrow({
      where: { id: created.id },
      include: POS_PRODUCT_INCLUDE,
    });
    return NextResponse.json({ product: toPosProduct(product), stock: stockByWarehouse(product) }, { status: 201 });
  } catch (error: any) {
    console.error("POST POS barcode register error:", error);
    const message =
      error.code === "P2002" ? "That SKU is already used by another product." : error.message || "Product was not saved.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
