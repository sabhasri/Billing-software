import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { calculateStockStatus } from "@/lib/stockStatusEngine";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const warehouse = searchParams.get("warehouse") || "All";
    const supplier = searchParams.get("supplier") || "All";
    const category = searchParams.get("category") || "All";
    const status = searchParams.get("status") || "All";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = {
      storeId: store.id,
      status: { not: "Deleted" },
    };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { sku: { contains: search, mode: "insensitive" } },
        { barcode: { contains: search, mode: "insensitive" } },
        { brand: { contains: search, mode: "insensitive" } },
      ];
    }

    if (warehouse !== "All") {
      where.OR = [
        { warehouseId: warehouse },
        { warehouse: { name: { equals: warehouse, mode: "insensitive" } } },
      ];
    }

    if (supplier !== "All") {
      where.OR = [
        { preferredSupplierId: supplier },
        { preferredSupplier: { name: { equals: supplier, mode: "insensitive" } } },
      ];
    }

    if (category !== "All") {
      where.OR = [
        { categoryId: category },
        { category: { name: { equals: category, mode: "insensitive" } } },
      ];
    }

    if (status !== "All") {
      where.stockStatus = status;
    }

    // Fetch all products for store to calculate counters
    const allProducts = await prisma.product.findMany({
      where: { storeId: store.id, status: { not: "Deleted" } },
      select: {
        id: true,
        openingStock: true,
        minStock: true,
        reorderLevel: true,
        maximumStock: true,
        stockStatus: true,
      },
    });

    let lowStockCount = 0;
    let criticalStockCount = 0;
    let outOfStockCount = 0;
    let overstockCount = 0;

    for (const p of allProducts) {
      const st = calculateStockStatus(
        p.openingStock,
        p.minStock || 10,
        p.reorderLevel || 10,
        p.maximumStock || 100
      );
      if (st === "Low Stock") lowStockCount++;
      if (st === "Critical Stock") criticalStockCount++;
      if (st === "Out of Stock") outOfStockCount++;
      if (st === "Overstock") overstockCount++;
    }

    // Pending PO Drafts & Today's Reorders Count
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [pendingReordersCount, todayReordersCount, productsList, totalFiltered] = await Promise.all([
      prisma.purchaseOrder.count({ where: { status: "Draft" } }),
      prisma.purchaseOrder.count({ where: { createdAt: { gte: todayStart } } }),
      prisma.product.findMany({
        where,
        include: {
          category: { select: { name: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          preferredSupplier: { select: { id: true, name: true, phone: true, email: true } },
        },
        orderBy: { openingStock: "asc" },
        skip,
        take: limit,
      }),
      prisma.product.count({ where }),
    ]);

    const mapped = productsList.map((p) => {
      const currentStock = p.openingStock;
      const computedStatus = calculateStockStatus(
        currentStock,
        p.minStock || 10,
        p.reorderLevel || 10,
        p.maximumStock || 100
      );
      const recommendedReorderQty = Math.max(
        p.reorderQuantity || 50,
        (p.maximumStock || 100) - currentStock
      );

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.manufacturerBarcode || p.internalBarcode || p.barcode || p.sku,
        manufacturerBarcode: p.manufacturerBarcode || null,
        internalBarcode: p.internalBarcode || null,
        barcodeSource: p.barcodeSource,
        category: p.category.name,
        warehouseId: p.warehouseId,
        warehouseName: p.warehouse ? p.warehouse.name : "Main Store",
        currentStock,
        minStock: p.minStock,
        reorderLevel: p.reorderLevel,
        maximumStock: p.maximumStock,
        reorderQuantity: p.reorderQuantity || 50,
        economicOrderQuantity: p.economicOrderQuantity || 100,
        leadTimeDays: p.leadTimeDays || 7,
        autoReorder: p.autoReorder || false,
        stockStatus: computedStatus,
        lastReorderDate: p.lastReorderDate ? p.lastReorderDate.toISOString() : null,
        preferredSupplierId: p.preferredSupplierId,
        preferredSupplierName: p.preferredSupplier ? p.preferredSupplier.name : "Unassigned Supplier",
        preferredSupplierPhone: p.preferredSupplier ? p.preferredSupplier.phone : null,
        recommendedReorderQuantity: recommendedReorderQty,
        purchasePrice: Number(p.purchasePrice),
        sellingPrice: Number(p.sellingPrice),
      };
    });

    return NextResponse.json({
      summary: {
        totalAlerts: lowStockCount + criticalStockCount + outOfStockCount + overstockCount,
        lowStockCount,
        criticalStockCount,
        outOfStockCount,
        overstockCount,
        pendingReordersCount,
        todayReordersCount,
      },
      products: mapped,
      total: totalFiltered,
      page,
      limit,
      totalPages: Math.ceil(totalFiltered / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/inventory/alerts error:", error);
    return NextResponse.json({ error: "Failed to fetch low stock alerts" }, { status: 500 });
  }
}
