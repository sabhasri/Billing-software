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

    const accounts = await prisma.account.findMany({
      where: { storeId: store.id },
      include: {
        ledgerEntries: { where: { status: "Posted" } },
      },
      orderBy: { accountCode: "asc" },
    });

    let totalDebitSum = 0;
    let totalCreditSum = 0;

    const rows = accounts.map((acc) => {
      const openBal = Number(acc.openingBalance);
      let periodDebit = 0;
      let periodCredit = 0;

      for (const l of acc.ledgerEntries) {
        periodDebit += Number(l.debit);
        periodCredit += Number(l.credit);
      }

      let debitCol = 0;
      let creditCol = 0;

      if (acc.accountType === "Assets" || acc.accountType === "Expenses") {
        const netBal = openBal + periodDebit - periodCredit;
        if (netBal >= 0) debitCol = netBal;
        else creditCol = Math.abs(netBal);
      } else {
        const netBal = openBal + periodCredit - periodDebit;
        if (netBal >= 0) creditCol = netBal;
        else debitCol = Math.abs(netBal);
      }

      totalDebitSum += debitCol;
      totalCreditSum += creditCol;

      return {
        id: acc.id,
        accountCode: acc.accountCode,
        accountName: acc.accountName,
        accountType: acc.accountType,
        openingBalance: openBal,
        periodDebit: Number(periodDebit.toFixed(2)),
        periodCredit: Number(periodCredit.toFixed(2)),
        debit: Number(debitCol.toFixed(2)),
        credit: Number(creditCol.toFixed(2)),
      };
    });

    const isBalanced = Math.abs(totalDebitSum - totalCreditSum) < 0.01;

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      isBalanced,
      totalDebit: Number(totalDebitSum.toFixed(2)),
      totalCredit: Number(totalCreditSum.toFixed(2)),
      difference: Number(Math.abs(totalDebitSum - totalCreditSum).toFixed(2)),
      accounts: rows,
    });
  } catch (error: any) {
    console.error("GET /api/reports/trial-balance error:", error);
    return NextResponse.json({ error: "Failed to generate Trial Balance" }, { status: 500 });
  }
}
