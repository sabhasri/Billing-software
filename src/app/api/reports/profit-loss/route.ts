import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.financial");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const whereSales: any = { storeId: store.id };
    const wherePurchases: any = { storeId: store.id };
    const whereExpenses: any = { storeId: store.id, status: "Approved" };
    const whereIncomes: any = { storeId: store.id };

    if (startDate || endDate) {
      const dateFilter: any = {};
      if (startDate) dateFilter.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        dateFilter.lte = eDate;
      }
      whereSales.createdAt = dateFilter;
      wherePurchases.orderDate = dateFilter;
      whereExpenses.expenseDate = dateFilter;
      whereIncomes.incomeDate = dateFilter;
    }

    const [sales, purchases, expenses, incomes] = await Promise.all([
      prisma.sale.findMany({ where: whereSales }),
      prisma.purchaseOrder.findMany({ where: wherePurchases }),
      (prisma as any).expense.findMany({ where: whereExpenses }),
      (prisma as any).income.findMany({ where: whereIncomes }),
    ]);

    const salesRevenue = sales.reduce((acc, s) => acc + Number(s.subtotal), 0);
    const cogs = purchases.reduce((acc, p) => acc + Number(p.subtotal), 0);
    const grossProfit = salesRevenue - cogs;

    const operatingExpenses = expenses.reduce((acc: number, e: any) => acc + Number(e.amount), 0);
    const otherIncome = incomes.reduce((acc: number, i: any) => acc + Number(i.amount), 0);

    const operatingIncome = grossProfit - operatingExpenses;
    const netProfit = operatingIncome + otherIncome;

    return NextResponse.json({
      period: {
        startDate: startDate || "All Time",
        endDate: endDate || "All Time",
      },
      summary: {
        salesRevenue: Number(salesRevenue.toFixed(2)),
        cogs: Number(cogs.toFixed(2)),
        grossProfit: Number(grossProfit.toFixed(2)),
        grossMarginPercentage: salesRevenue > 0 ? Number(((grossProfit / salesRevenue) * 100).toFixed(2)) : 0,
        operatingExpenses: Number(operatingExpenses.toFixed(2)),
        operatingIncome: Number(operatingIncome.toFixed(2)),
        otherIncome: Number(otherIncome.toFixed(2)),
        netProfit: Number(netProfit.toFixed(2)),
        netMarginPercentage: salesRevenue > 0 ? Number(((netProfit / salesRevenue) * 100).toFixed(2)) : 0,
      },
    });
  } catch (error: any) {
    console.error("GET /api/reports/profit-loss error:", error);
    return NextResponse.json({ error: "Failed to generate Profit & Loss Statement" }, { status: 500 });
  }
}
