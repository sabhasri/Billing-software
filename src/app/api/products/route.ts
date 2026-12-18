import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { ProductEngine } from "@/lib/products/ProductEngine";

const productCreateSchema = z.object({
  name: z.string().min(1, "Product name is required"),
  sku: z.string().optional().nullable(),
  barcode: z.string().optional().nullable(),
  manufacturerBarcode: z.string().optional().nullable(),
  internalBarcode: z.string().optional().nullable(),
  barcodeType: z.string().optional().nullable(),
  barcodeSource: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  categoryId: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  warehouseId: z.string().optional().nullable(),
  brand: z.string().optional().nullable(),
  unit: z.string().default("Piece"),
  purchasePrice: z.number().min(0, "Purchase price must be positive"),
  sellingPrice: z.number().min(0, "Selling price must be positive"),
  mrp: z.number().optional().nullable(),
  taxPercentage: z.number().optional().nullable(),
  discountPercentage: z.number().optional().nullable(),
  gstRate: z.number().optional().nullable(),
  openingStock: z.number().int().min(0).default(0),
  stock: z.number().optional().nullable(),
  minStock: z.number().default(10),
  reorderLevel: z.number().default(10),
  maximumStock: z.number().default(100),
  status: z.enum(["Active", "Inactive"]).default("Active"),
  imageUrl: z.string().optional().nullable(),
  hsnCode: z.string().optional().nullable(),
  weight: z.string().optional().nullable(),
  dimensions: z.string().optional().nullable(),
  preferredSupplierId: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("products.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json([]);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "All";
    const warehouse = searchParams.get("warehouse") || "All";
    const brand = searchParams.get("brand") || "All";
    const status = searchParams.get("status") || "All";
    const lowStock = searchParams.get("lowStock") === "true";
    const outOfStock = searchParams.get("outOfStock") === "true";

    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);

    const result = await ProductEngine.getProducts({
      storeId: store.id,
      search,
      category,
      warehouse,
      brand,
      status,
      lowStock,
      outOfStock,
      sortBy,
      sortOrder,
      page,
      limit,
    });

    console.log(`[GET /api/products] Returning ${result.products.length} products (Total in DB / matched: ${result.totalCount})`);

    return NextResponse.json(result.products);
  } catch (error: any) {
    console.error("[GET /api/products]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch products",
        details: error.message,
        stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("products.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = productCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const product = await ProductEngine.createProduct({
      storeId: store.id,
      userId: user.id,
      userName: user.name,
      name: data.name,
      sku: data.sku,
      barcode: data.barcode,
      manufacturerBarcode: data.manufacturerBarcode,
      internalBarcode: data.internalBarcode,
      barcodeType: data.barcodeType,
      barcodeSource: data.barcodeSource,
      description: data.description,
      categoryId: data.categoryId,
      category: data.category,
      warehouseId: data.warehouseId,
      brand: data.brand,
      unit: data.unit,
      purchasePrice: data.purchasePrice,
      sellingPrice: data.sellingPrice,
      mrp: data.mrp,
      mrpSource: data.mrp && data.mrp > 0 ? "Entered on Products page" : null,
      mrpStatus: data.mrp && data.mrp > 0 ? "Entered" : null,
      taxPercentage: data.taxPercentage,
      discountPercentage: data.discountPercentage,
      gstRate: data.gstRate,
      openingStock: data.openingStock,
      minStock: data.minStock,
      reorderLevel: data.reorderLevel,
      maximumStock: data.maximumStock,
      status: data.status,
      imageUrl: data.imageUrl,
      hsnCode: data.hsnCode,
      weight: data.weight,
      dimensions: data.dimensions,
      preferredSupplierId: data.preferredSupplierId || data.supplierId || undefined,
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/products]:", error);
    return NextResponse.json({ error: error.message || "Failed to create product" }, { status: 400 });
  }
}
