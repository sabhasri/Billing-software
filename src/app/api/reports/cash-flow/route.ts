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

    const [sales, customerPayments, supplierPayments, expenses, incomes] = await Promise.all([
      prisma.sale.findMany({ where: { storeId: store.id, paymentMode: { not: "Credit" } } }),
      (prisma as any).customerPayment.findMany({ where: { storeId: store.id } }),
      (prisma as any).supplierPayment.findMany({ where: { storeId: store.id } }),
      (prisma as any).expense.findMany({ where: { storeId: store.id, status: "Approved" } }),
      (prisma as any).income.findMany({ where: { storeId: store.id } }),
    ]);

    const posCashIn = sales.reduce((acc, s) => acc + Number(s.total), 0);
    const arCashIn = customerPayments.reduce((acc: number, p: any) => acc + Number(p.amount), 0);
    const otherCashIn = incomes.reduce((acc: number, i: any) => acc + Number(i.totalAmount), 0);
    const totalOperatingInflow = posCashIn + arCashIn + otherCashIn;

    const apCashOut = supplierPayments.reduce((acc: number, p: any) => acc + Number(p.amount), 0);
    const expenseCashOut = expenses.reduce((acc: number, e: any) => acc + Number(e.totalAmount), 0);
    const totalOperatingOutflow = apCashOut + expenseCashOut;

    const netOperatingCash = totalOperatingInflow - totalOperatingOutflow;
    const netInvestingCash = 0;
    const netFinancingCash = 0;

    const netCashChange = netOperatingCash + netInvestingCash + netFinancingCash;

    const [cashAccounts, bankAccounts] = await Promise.all([
      (prisma as any).cashAccount.findMany({ where: { storeId: store.id } }),
      (prisma as any).bankAccount.findMany({ where: { storeId: store.id } }),
    ]);

    const currentCash = cashAccounts.reduce((acc: number, c: any) => acc + Number(c.currentBalance), 0);
    const currentBank = bankAccounts.reduce((acc: number, b: any) => acc + Number(b.currentBalance), 0);
    const closingCash = currentCash + currentBank;
    const openingCash = Math.max(0, closingCash - netCashChange);

    return NextResponse.json({
      summary: {
        operatingActivities: {
          posCashIn: Number(posCashIn.toFixed(2)),
          customerCollections: Number(arCashIn.toFixed(2)),
          otherIncomes: Number(otherCashIn.toFixed(2)),
          totalInflow: Number(totalOperatingInflow.toFixed(2)),
          supplierDisbursals: Number(apCashOut.toFixed(2)),
          operatingExpenses: Number(expenseCashOut.toFixed(2)),
          totalOutflow: Number(totalOperatingOutflow.toFixed(2)),
          netOperatingCash: Number(netOperatingCash.toFixed(2)),
        },
        investingActivities: {
          netInvestingCash: Number(netInvestingCash.toFixed(2)),
        },
        financingActivities: {
          netFinancingCash: Number(netFinancingCash.toFixed(2)),
        },
        openingCash: Number(openingCash.toFixed(2)),
        netCashChange: Number(netCashChange.toFixed(2)),
        closingCash: Number(closingCash.toFixed(2)),
      },
    });
  } catch (error: any) {
    console.error("GET /api/reports/cash-flow error:", error);
    return NextResponse.json({ error: "Failed to generate Cash Flow Statement" }, { status: 500 });
  }
}
