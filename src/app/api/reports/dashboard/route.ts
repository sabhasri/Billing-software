import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { calculateStockStatus } from "@/lib/stockStatusEngine";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const now = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);

    const [
      products,
      warehousesCount,
      pendingTransfersCount,
      pendingPOCount,
      batches,
      recentSales,
      categories,
    ] = await Promise.all([
      prisma.product.findMany({
        where: { storeId: store.id, status: { not: "Deleted" } },
        include: { category: { select: { name: true } }, warehouse: { select: { name: true } } },
      }),
      prisma.warehouse.count({ where: { storeId: store.id } }),
      prisma.stockTransfer.count({ where: { sourceWarehouse: { storeId: store.id }, status: { in: ["Pending", "Approved", "Shipped"] } } }),
      prisma.purchaseOrder.count({ where: { status: "Draft" } }),
      prisma.inventoryBatch.findMany({
        where: { product: { storeId: store.id } },
        select: { expiryDate: true, quantityAvailable: true, unitCost: true, status: true },
      }),
      prisma.saleItem.findMany({
        where: { sale: { createdAt: { gte: thirtyDaysAgo } } },
        select: { productId: true, quantity: true, total: true },
      }),
      prisma.category.findMany({ where: { storeId: store.id } }),
    ]);

    // Dashboard Cards Calculation
    let totalInventoryValue = 0;
    let totalStockQty = 0;
    let lowStock = 0;
    let criticalStock = 0;
    let outOfStock = 0;
    let overstock = 0;

    const prodSalesMap: Record<string, number> = {};
    for (const item of recentSales) {
      prodSalesMap[item.productId] = (prodSalesMap[item.productId] || 0) + item.quantity;
    }

    let fastMovingCount = 0;
    let slowMovingCount = 0;
    let deadStockCount = 0;

    for (const p of products) {
      const stock = p.openingStock;
      const cost = Number(p.purchasePrice);
      totalInventoryValue += stock * cost;
      totalStockQty += stock;

      const status = calculateStockStatus(
        stock,
        p.minStock || 10,
        p.reorderLevel || 10,
        p.maximumStock || 100
      );

      if (status === "Low Stock") lowStock++;
      if (status === "Critical Stock") criticalStock++;
      if (status === "Out of Stock") outOfStock++;
      if (status === "Overstock") overstock++;

      const thirtyDaySalesCount = prodSalesMap[p.id] || 0;
      if (thirtyDaySalesCount > 20) fastMovingCount++;
      else if (thirtyDaySalesCount > 0) slowMovingCount++;
      else deadStockCount++;
    }

    // Expiry Metrics
    let expiringSoon = 0;
    let expiredProducts = 0;
    for (const b of batches) {
      if (b.expiryDate) {
        const exp = new Date(b.expiryDate);
        if (exp < now) expiredProducts++;
        else if (exp <= in30Days) expiringSoon++;
      }
    }

    // Total 30-Day Sales Volume
    const total30DaySalesQty = recentSales.reduce((acc, curr) => acc + curr.quantity, 0);
    const averageDailySales = Number((total30DaySalesQty / 30).toFixed(1));
    const averageStockValue = products.length > 0 ? Number((totalInventoryValue / products.length).toFixed(2)) : 0;
    const inventoryTurnover = totalInventoryValue > 0 ? Number(((total30DaySalesQty * 12) / (totalStockQty || 1)).toFixed(2)) : 0;

    // Category Distribution
    const categoryDistributionMap: Record<string, { count: number; value: number }> = {};
    for (const p of products) {
      const cName = p.category ? p.category.name : "Uncategorized";
      if (!categoryDistributionMap[cName]) categoryDistributionMap[cName] = { count: 0, value: 0 };
      categoryDistributionMap[cName].count++;
      categoryDistributionMap[cName].value += p.openingStock * Number(p.purchasePrice);
    }

    const categoryBreakdown = Object.entries(categoryDistributionMap).map(([name, data]) => ({
      category: name,
      productCount: data.count,
      totalValue: Number(data.value.toFixed(2)),
    }));

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Reports",
        action: "Dashboard Viewed",
        description: "Viewed Inventory Reports & Analytics Dashboard",
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      cards: {
        totalProducts: products.length,
        totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
        totalWarehouses: warehousesCount,
        lowStockProducts: lowStock,
        criticalStock,
        outOfStock,
        overstock,
        expiringSoon,
        expiredProducts,
        inventoryTurnover,
        averageStockValue,
        averageDailySales,
        slowMovingItems: slowMovingCount,
        fastMovingItems: fastMovingCount,
        deadStock: deadStockCount,
        pendingTransfers: pendingTransfersCount,
        pendingPurchaseOrders: pendingPOCount,
      },
      categoryBreakdown,
    });
  } catch (error: any) {
    console.error("GET /api/reports/dashboard error:", error);
    return NextResponse.json({ error: "Failed to fetch dashboard reports" }, { status: 500 });
  }
}
