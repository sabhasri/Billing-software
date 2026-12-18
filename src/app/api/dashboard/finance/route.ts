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

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      todaySales,
      todayPurchases,
      todayExpenses,
      todayIncomes,
      cashAccounts,
      bankAccounts,
      receivables,
      payables,
      inventory,
      monthlySales,
      monthlyPurchases,
      monthlyExpenses,
      monthlyIncomes,
    ] = await Promise.all([
      prisma.sale.aggregate({ where: { storeId: store.id, createdAt: { gte: todayStart } }, _sum: { total: true } }),
      prisma.purchaseOrder.aggregate({ where: { warehouse: { storeId: store.id }, orderDate: { gte: todayStart } }, _sum: { total: true } }),
      (prisma as any).expense.aggregate({ where: { storeId: store.id, expenseDate: { gte: todayStart }, status: "Approved" }, _sum: { totalAmount: true } }),
      (prisma as any).income.aggregate({ where: { storeId: store.id, incomeDate: { gte: todayStart } }, _sum: { totalAmount: true } }),
      (prisma as any).cashAccount.findMany({ where: { storeId: store.id } }),
      (prisma as any).bankAccount.findMany({ where: { storeId: store.id } }),
      (prisma as any).customerReceivable.findMany({ where: { storeId: store.id, amountOutstanding: { gt: 0 } } }),
      (prisma as any).supplierPayable.findMany({ where: { storeId: store.id, amountOutstanding: { gt: 0 } } }),
      prisma.inventory.findMany({ where: { warehouse: { storeId: store.id } }, include: { product: true } }),
      prisma.sale.aggregate({ where: { storeId: store.id, createdAt: { gte: monthStart } }, _sum: { subtotal: true, total: true, cgst: true, sgst: true } }),
      prisma.purchaseOrder.aggregate({ where: { warehouse: { storeId: store.id }, orderDate: { gte: monthStart } }, _sum: { subtotal: true, cgst: true, sgst: true } }),
      (prisma as any).expense.aggregate({ where: { storeId: store.id, expenseDate: { gte: monthStart }, status: "Approved" }, _sum: { amount: true, taxAmount: true, totalAmount: true } }),
      (prisma as any).income.aggregate({ where: { storeId: store.id, incomeDate: { gte: monthStart } }, _sum: { amount: true, totalAmount: true } }),
    ]);

    const cashBal = cashAccounts.reduce((acc: number, c: any) => acc + Number(c.currentBalance), 0);
    const bankBal = bankAccounts.reduce((acc: number, b: any) => acc + Number(b.currentBalance), 0);
    const arTotal = receivables.reduce((acc: number, r: any) => acc + Number(r.amountOutstanding), 0);
    const apTotal = payables.reduce((acc: number, p: any) => acc + Number(p.amountOutstanding), 0);
    const invVal = inventory.reduce((acc, i) => acc + i.currentStock * Number(i.product.purchasePrice || 0), 0);

    const mRev = monthlySales?._sum?.subtotal ? Number(monthlySales._sum.subtotal) : 0;
    const mCogs = monthlyPurchases?._sum?.subtotal ? Number(monthlyPurchases._sum.subtotal) : 0;
    const mExp = monthlyExpenses?._sum?.amount ? Number(monthlyExpenses._sum.amount) : 0;
    const mInc = monthlyIncomes?._sum?.amount ? Number(monthlyIncomes._sum.amount) : 0;

    const grossProfit = mRev - mCogs;
    const netProfit = grossProfit - mExp + mInc;

    const gstOutput = (monthlySales?._sum?.cgst ? Number(monthlySales._sum.cgst) : 0) * 2;
    const gstInput = (monthlyPurchases?._sum?.cgst ? Number(monthlyPurchases._sum.cgst) : 0) * 2 + (monthlyExpenses?._sum?.taxAmount ? Number(monthlyExpenses._sum.taxAmount) : 0);
    const gstPayable = Math.max(0, gstOutput - gstInput);

    const workingCapital = cashBal + bankBal + arTotal + invVal - apTotal;

    return NextResponse.json({
      today: {
        sales: Number((todaySales?._sum?.total ? Number(todaySales._sum.total) : 0).toFixed(2)),
        purchases: Number((todayPurchases?._sum?.total ? Number(todayPurchases._sum.total) : 0).toFixed(2)),
        expenses: Number((todayExpenses?._sum?.totalAmount ? Number(todayExpenses._sum.totalAmount) : 0).toFixed(2)),
        income: Number((todayIncomes?._sum?.totalAmount ? Number(todayIncomes._sum.totalAmount) : 0).toFixed(2)),
      },
      liquidity: {
        cashBalance: Number(cashBal.toFixed(2)),
        bankBalance: Number(bankBal.toFixed(2)),
        totalLiquidity: Number((cashBal + bankBal).toFixed(2)),
      },
      workingCapital: {
        outstandingReceivables: Number(arTotal.toFixed(2)),
        outstandingPayables: Number(apTotal.toFixed(2)),
        inventoryValue: Number(invVal.toFixed(2)),
        workingCapital: Number(workingCapital.toFixed(2)),
      },
      profitability: {
        monthlyRevenue: Number(mRev.toFixed(2)),
        cogs: Number(mCogs.toFixed(2)),
        grossProfit: Number(grossProfit.toFixed(2)),
        monthlyExpenses: Number(mExp.toFixed(2)),
        otherIncome: Number(mInc.toFixed(2)),
        netProfit: Number(netProfit.toFixed(2)),
      },
      tax: {
        gstOutput: Number(gstOutput.toFixed(2)),
        gstInput: Number(gstInput.toFixed(2)),
        gstPayable: Number(gstPayable.toFixed(2)),
      },
    });
  } catch (error: any) {
    console.error("GET /api/dashboard/finance error:", error);
    return NextResponse.json({ error: "Failed to fetch Financial Dashboard metrics" }, { status: 500 });
  }
}
