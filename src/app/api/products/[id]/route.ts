import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { ProductEngine } from "@/lib/products/ProductEngine";

const productUpdateSchema = z.object({
  name: z.string().min(1, "Product name is required"),
  description: z.string().optional().nullable(),
  sku: z.string().optional().nullable(),
  barcode: z.string().optional().nullable(),
  manufacturerBarcode: z.string().optional().nullable(),
  internalBarcode: z.string().optional().nullable(),
  barcodeType: z.string().optional().nullable(),
  barcodeSource: z.string().optional().nullable(),
  brand: z.string().optional().nullable(),
  categoryId: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  warehouseId: z.string().optional().nullable(),
  unit: z.string().default("Piece"),
  purchasePrice: z.number().min(0, "Purchase price must be positive"),
  sellingPrice: z.number().min(0, "Selling price must be positive"),
  mrp: z.number().optional().nullable(),
  taxPercentage: z.number().optional().nullable(),
  discountPercentage: z.number().optional().nullable(),
  gstRate: z.number().optional().nullable(),
  minStock: z.number().default(10),
  reorderLevel: z.number().default(10),
  maximumStock: z.number().default(100),
  status: z.enum(["Active", "Inactive"]).default("Active"),
  imageUrl: z.string().optional().nullable(),
  hsnCode: z.string().optional().nullable(),
  weight: z.string().optional().nullable(),
  dimensions: z.string().optional().nullable(),
  currentStock: z.number().optional().nullable(), // Direct edit forbidden
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("products.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const { id } = await params;
    const p = await prisma.product.findFirst({
      where: { id, storeId: store.id },
      include: {
        category: true,
        warehouse: true,
        inventory: {
          include: { warehouse: true },
        },
        inventoryBatches: {
          where: { isRecalled: false, quantityAvailable: { gt: 0 }, status: { notIn: ["Recalled", "Expired", "Disposed"] } },
        },
      },
    });

    if (!p || p.status === "Deleted") {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const batchStockSum = p.inventoryBatches.reduce((sum, b) => sum + b.quantityAvailable, 0);
    const inventoryStockSum = p.inventory.reduce((sum, inv) => sum + inv.currentStock, 0);
    const currentStock = Math.max(batchStockSum, inventoryStockSum);
    const reservedStock = p.reservedStock || 0;
    const availableStock = Math.max(0, currentStock - reservedStock);

    return NextResponse.json({
      id: p.id,
      name: p.name,
      description: p.description || "",
      sku: p.sku,
      barcode: p.barcode || "",
      brand: p.brand || "Generic",
      category: p.category.name,
      categoryId: p.categoryId,
      warehouseId: p.warehouseId || p.inventory[0]?.warehouseId || null,
      warehouseName: p.warehouse?.name || p.inventory[0]?.warehouse?.name || "Main Store",
      unit: p.unit,
      purchasePrice: Number(p.purchasePrice),
      sellingPrice: Number(p.sellingPrice),
      mrp: p.mrp ? Number(p.mrp) : 0,
      taxPercentage: Number(p.taxPercentage || p.gstRate || 0),
      discountPercentage: Number(p.discountPercentage || 0),
      gstRate: Number(p.gstRate || 0),
      currentStock,
      reservedStock,
      availableStock,
      stock: currentStock,
      minStock: p.minStock,
      reorderLevel: p.reorderLevel,
      maximumStock: p.maximumStock,
      status: availableStock === 0 ? "Out of Stock" : p.status,
      imageUrl: p.imageUrl || "",
      hsnCode: p.hsnCode || "",
      weight: p.weight || "",
      dimensions: p.dimensions || "",
      createdBy: p.createdBy || "System",
      updatedBy: p.updatedBy || "System",
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    });
  } catch (error: any) {
    console.error("[GET /api/products/:id]:", error);
    return NextResponse.json({ error: "Failed to fetch product" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("products.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { id } = await params;
    const existing = await prisma.product.findFirst({
      where: { id, storeId: store.id },
      include: { inventory: true },
    });

    if (!existing || existing.status === "Deleted") {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const body = await req.json();

    // Direct editing of currentStock is prohibited
    const calculatedCurrentStock = existing.inventory.reduce((sum, inv) => sum + inv.currentStock, 0);
    if (body.currentStock !== undefined && body.currentStock !== null && body.currentStock !== calculatedCurrentStock) {
      return NextResponse.json(
        { error: "Direct editing of current stock is prohibited. Stock levels can only be modified through Purchases, Sales, Transfers, or Inventory Adjustments." },
        { status: 400 }
      );
    }

    const validation = productUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const updatedProduct = await ProductEngine.updateProduct({
      storeId: store.id,
      userId: user.id,
      userName: user.name,
      productId: id,
      name: data.name,
      description: data.description,
      sku: data.sku,
      barcode: data.barcode,
      manufacturerBarcode: data.manufacturerBarcode,
      internalBarcode: data.internalBarcode,
      barcodeType: data.barcodeType,
      barcodeSource: data.barcodeSource,
      brand: data.brand,
      categoryId: data.categoryId,
      category: data.category,
      warehouseId: data.warehouseId,
      unit: data.unit,
      purchasePrice: data.purchasePrice,
      sellingPrice: data.sellingPrice,
      mrp: data.mrp,
      mrpSource: "Entered on Products page",
      mrpStatus: "Entered",
      taxPercentage: data.taxPercentage,
      discountPercentage: data.discountPercentage,
      gstRate: data.gstRate,
      minStock: data.minStock,
      reorderLevel: data.reorderLevel,
      maximumStock: data.maximumStock,
      status: data.status,
      imageUrl: data.imageUrl,
      hsnCode: data.hsnCode,
      weight: data.weight,
      dimensions: data.dimensions,
    });

    return NextResponse.json(updatedProduct);
  } catch (error: any) {
    console.error("[PUT /api/products/:id]:", error);
    return NextResponse.json({ error: error.message || "Failed to update product" }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("products.delete");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { id } = await params;

    const deleted = await ProductEngine.softDeleteProduct(id, store.id, user.id, user.name);

    return NextResponse.json({
      success: true,
      message: `Product "${deleted.name}" soft-deleted successfully (status set to Deleted).`,
    });
  } catch (error: any) {
    console.error("[DELETE /api/products/:id]:", error);
    return NextResponse.json({ error: error.message || "Failed to delete product" }, { status: 400 });
  }
}
