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
    const productId = searchParams.get("productId");

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const whereProduct: any = { storeId: store.id, status: { not: "Deleted" } };
    if (productId) whereProduct.id = productId;

    const products = await prisma.product.findMany({
      where: whereProduct,
      include: {
        category: { select: { name: true } },
        warehouse: { select: { name: true } },
        preferredSupplier: { select: { name: true } },
      },
      take: 100,
    });

    const productIds = products.map((p) => p.id);

    // Aggregate sales in last 30 days
    const salesAgg = await prisma.saleItem.groupBy({
      by: ["productId"],
      where: {
        productId: { in: productIds },
        createdAt: { gte: thirtyDaysAgo },
      },
      _sum: { quantity: true },
    });

    const salesMap: Record<string, number> = {};
    for (const item of salesAgg) {
      salesMap[item.productId] = item._sum.quantity || 0;
    }

    const forecastData = products.map((p) => {
      const totalSold30Days = salesMap[p.id] || 0;
      const averageDailySales = Number((totalSold30Days / 30).toFixed(2));
      const weeklyUsage = Number((averageDailySales * 7).toFixed(1));
      const monthlyUsage = Number((averageDailySales * 30).toFixed(1));

      const currentStock = p.openingStock;
      const estimatedDaysRemaining =
        averageDailySales > 0 ? Math.floor(currentStock / averageDailySales) : 999;

      // Calculate suggested reorder date
      let suggestedReorderDate: string | null = null;
      if (averageDailySales > 0) {
        const daysToReorderLevel = Math.max(0, Math.floor((currentStock - p.reorderLevel) / averageDailySales));
        const targetDate = new Date();
        targetDate.setDate(targetDate.getDate() + daysToReorderLevel);
        suggestedReorderDate = targetDate.toISOString().split("T")[0];
      }

      const stockStatus = calculateStockStatus(
        currentStock,
        p.minStock || 10,
        p.reorderLevel || 10,
        p.maximumStock || 100
      );

      const suggestedOrderQuantity = Math.max(
        p.reorderQuantity || 50,
        (p.maximumStock || 100) - currentStock
      );

      return {
        productId: p.id,
        name: p.name,
        sku: p.sku,
        barcode: p.manufacturerBarcode || p.internalBarcode || p.barcode || p.sku,
        category: p.category.name,
        warehouseName: p.warehouse ? p.warehouse.name : "Main Store",
        preferredSupplierName: p.preferredSupplier ? p.preferredSupplier.name : "Unassigned",
        currentStock,
        minStock: p.minStock,
        reorderLevel: p.reorderLevel,
        maximumStock: p.maximumStock,
        leadTimeDays: p.leadTimeDays || 7,
        stockStatus,
        totalSold30Days,
        averageDailySales,
        weeklyUsage,
        monthlyUsage,
        estimatedDaysRemaining,
        suggestedReorderDate,
        suggestedOrderQuantity,
      };
    });

    return NextResponse.json(forecastData);
  } catch (error: any) {
    console.error("GET /api/inventory/forecast error:", error);
    return NextResponse.json({ error: "Failed to generate stock forecast" }, { status: 500 });
  }
}
