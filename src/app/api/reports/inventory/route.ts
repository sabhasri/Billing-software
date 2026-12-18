import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { calculateStockStatus } from "@/lib/stockStatusEngine";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "summary";
    const warehouseId = searchParams.get("warehouseId");
    const categoryId = searchParams.get("categoryId");
    const supplierId = searchParams.get("supplierId");
    const search = searchParams.get("search") || "";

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

    if (warehouseId && warehouseId !== "All") where.warehouseId = warehouseId;
    if (categoryId && categoryId !== "All") where.categoryId = categoryId;
    if (supplierId && supplierId !== "All") where.preferredSupplierId = supplierId;

    const products = await prisma.product.findMany({
      where,
      include: {
        category: { select: { name: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        preferredSupplier: { select: { id: true, name: true } },
      },
      orderBy: { name: "asc" },
    });

    const mapped = products.map((p) => {
      const stock = p.openingStock;
      const purchasePrice = Number(p.purchasePrice);
      const sellingPrice = Number(p.sellingPrice);
      const stockValue = Number((stock * purchasePrice).toFixed(2));
      const retailValue = Number((stock * sellingPrice).toFixed(2));
      const potentialMargin = Number((retailValue - stockValue).toFixed(2));
      const stockStatus = calculateStockStatus(
        stock,
        p.minStock || 10,
        p.reorderLevel || 10,
        p.maximumStock || 100
      );

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.manufacturerBarcode || p.internalBarcode || p.barcode || p.sku,
        category: p.category ? p.category.name : "Uncategorized",
        warehouse: p.warehouse ? p.warehouse.name : "Main Store",
        supplier: p.preferredSupplier ? p.preferredSupplier.name : "Unassigned",
        currentStock: stock,
        minStock: p.minStock,
        reorderLevel: p.reorderLevel,
        maximumStock: p.maximumStock,
        purchasePrice,
        sellingPrice,
        stockValue,
        retailValue,
        potentialMargin,
        stockStatus,
      };
    });

    return NextResponse.json({
      reportType,
      generatedAt: new Date().toISOString(),
      totalProducts: mapped.length,
      data: mapped,
    });
  } catch (error: any) {
    console.error("GET /api/reports/inventory error:", error);
    return NextResponse.json({ error: "Failed to generate inventory report" }, { status: 500 });
  }
}
