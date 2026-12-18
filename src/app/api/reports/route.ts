import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;
    const { searchParams } = new URL(req.url);
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const period = searchParams.get("period") || "today"; // today, week, month, year

    const store = await prisma.store.findFirst();
    if (!store) {
      return NextResponse.json({
        salesSummary: { total: 0, count: 0, avgOrderValue: 0, discountGiven: 0, taxCollected: 0 },
        paymentBreakdown: [],
        topProducts: [],
        categoryBreakdown: [],
        dailySales: [],
        lowStockAlerts: 0,
      });
    }

    // Determine date range
    let startDate: Date;
    let endDate = new Date();
    endDate.setHours(23, 59, 59, 999);

    if (from && to) {
      startDate = new Date(from);
      endDate = new Date(to);
      endDate.setHours(23, 59, 59, 999);
    } else {
      const now = new Date();
      switch (period) {
        case "week":
          startDate = new Date(now);
          startDate.setDate(now.getDate() - 7);
          break;
        case "month":
          startDate = new Date(now.getFullYear(), now.getMonth(), 1);
          break;
        case "year":
          startDate = new Date(now.getFullYear(), 0, 1);
          break;
        default: // today
          startDate = new Date(now);
          startDate.setHours(0, 0, 0, 0);
      }
    }

    const dateRange = { gte: startDate, lte: endDate };

    const [salesAgg, sales, paymentGroups, saleItems, inventoryData, customerCount] =
      await Promise.all([
        // Overall sales aggregate
        prisma.sale.aggregate({
          where: { storeId: store.id, createdAt: dateRange, status: "Completed" },
          _sum: { total: true, discountAmount: true, cgst: true, sgst: true },
          _count: { id: true },
        }),

        // Sales for daily breakdown
        prisma.sale.findMany({
          where: { storeId: store.id, createdAt: dateRange, status: "Completed" },
          select: { createdAt: true, total: true, paymentMode: true },
          orderBy: { createdAt: "asc" },
        }),

        // Payment mode breakdown
        prisma.sale.groupBy({
          by: ["paymentMode"],
          where: { storeId: store.id, createdAt: dateRange, status: "Completed" },
          _sum: { total: true },
          _count: { id: true },
        }),

        // Top-selling products
        prisma.saleItem.findMany({
          where: { sale: { storeId: store.id, createdAt: dateRange, status: "Completed" } },
          include: {
            product: {
              select: { name: true, sku: true, category: { select: { name: true } } },
            },
          },
        }),

        // Inventory for low stock
        prisma.inventory.findMany({
          include: {
            product: { select: { minStock: true, status: true } },
          },
        }),

        // Customer count
        prisma.customer.count({ where: { storeId: store.id, status: "Active" } }),
      ]);

    // Daily sales aggregation
    const dailyMap: Record<string, number> = {};
    for (const s of sales) {
      const day = new Date(s.createdAt).toISOString().substring(0, 10);
      dailyMap[day] = (dailyMap[day] || 0) + Number(s.total);
    }
    const dailySales = Object.entries(dailyMap)
      .map(([date, total]) => ({ date, total }))
      .sort((a, b) => a.date.localeCompare(b.date));

    // Product aggregation
    const productMap: Record<string, { name: string; sku: string; category: string; qty: number; revenue: number }> = {};
    for (const item of saleItems) {
      const pid = item.productId;
      if (!productMap[pid]) {
        productMap[pid] = {
          name: item.product.name,
          sku: item.product.sku,
          category: item.product.category.name,
          qty: 0,
          revenue: 0,
        };
      }
      productMap[pid].qty += item.quantity;
      productMap[pid].revenue += Number(item.total);
    }
    const topProducts = Object.values(productMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    // Category aggregation
    const categoryMap: Record<string, { qty: number; revenue: number }> = {};
    for (const item of saleItems) {
      const cat = item.product.category.name;
      if (!categoryMap[cat]) categoryMap[cat] = { qty: 0, revenue: 0 };
      categoryMap[cat].qty += item.quantity;
      categoryMap[cat].revenue += Number(item.total);
    }
    const categoryBreakdown = Object.entries(categoryMap).map(([name, data]) => ({
      name,
      ...data,
    }));

    // Low stock count
    const productStockMap: Record<string, { minStock: number; stock: number }> = {};
    for (const inv of inventoryData) {
      if (inv.product.status !== "Active") continue;
      const pid = inv.productId;
      if (!productStockMap[pid]) {
        productStockMap[pid] = { minStock: inv.product.minStock, stock: 0 };
      }
      productStockMap[pid].stock += inv.currentStock;
    }
    const lowStockAlerts = Object.values(productStockMap).filter(
      (p) => p.stock <= p.minStock
    ).length;

    const totalRevenue = Number(salesAgg._sum.total || 0);
    const totalCount = salesAgg._count.id;

    return NextResponse.json({
      salesSummary: {
        total: totalRevenue,
        count: totalCount,
        avgOrderValue: totalCount > 0 ? totalRevenue / totalCount : 0,
        discountGiven: Number(salesAgg._sum.discountAmount || 0),
        taxCollected: Number(salesAgg._sum.cgst || 0) + Number(salesAgg._sum.sgst || 0),
      },
      paymentBreakdown: paymentGroups.map((p) => ({
        method: p.paymentMode,
        total: Number(p._sum.total || 0),
        count: p._count.id,
      })),
      topProducts,
      categoryBreakdown,
      dailySales,
      lowStockAlerts,
      customerCount,
      period,
      dateRange: { from: startDate.toISOString(), to: endDate.toISOString() },
    });
  } catch (error: any) {
    console.error("GET Reports error:", error);
    return NextResponse.json({ error: "Failed to fetch report data" }, { status: 500 });
  }
}
