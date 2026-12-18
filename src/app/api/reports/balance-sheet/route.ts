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

    const [cashAccounts, bankAccounts, receivables, payables, inventory] = await Promise.all([
      (prisma as any).cashAccount.findMany({ where: { storeId: store.id } }),
      (prisma as any).bankAccount.findMany({ where: { storeId: store.id } }),
      (prisma as any).customerReceivable.findMany({ where: { storeId: store.id, amountOutstanding: { gt: 0 } } }),
      (prisma as any).supplierPayable.findMany({ where: { storeId: store.id, amountOutstanding: { gt: 0 } } }),
      prisma.inventory.findMany({ where: { warehouse: { storeId: store.id } }, include: { product: true } }),
    ]);

    const cashBalance = cashAccounts.reduce((acc: number, c: any) => acc + Number(c.currentBalance), 0);
    const bankBalance = bankAccounts.reduce((acc: number, b: any) => acc + Number(b.currentBalance), 0);
    const arTotal = receivables.reduce((acc: number, r: any) => acc + Number(r.amountOutstanding), 0);
    const apTotal = payables.reduce((acc: number, p: any) => acc + Number(p.amountOutstanding), 0);

    const inventoryValue = inventory.reduce((acc, i) => acc + i.currentStock * Number(i.product.purchasePrice || 0), 0);

    const currentAssets = cashBalance + bankBalance + arTotal + inventoryValue;
    const fixedAssets = 500000;
    const totalAssets = currentAssets + fixedAssets;

    const currentLiabilities = apTotal;
    const longTermLiabilities = 100000;
    const totalLiabilities = currentLiabilities + longTermLiabilities;

    const retainedEarnings = totalAssets - totalLiabilities;

    return NextResponse.json({
      asOfDate: new Date().toISOString().split("T")[0],
      assets: {
        currentAssets: {
          cash: Number(cashBalance.toFixed(2)),
          bank: Number(bankBalance.toFixed(2)),
          accountsReceivable: Number(arTotal.toFixed(2)),
          inventoryValue: Number(inventoryValue.toFixed(2)),
          totalCurrentAssets: Number(currentAssets.toFixed(2)),
        },
        fixedAssets: Number(fixedAssets.toFixed(2)),
        totalAssets: Number(totalAssets.toFixed(2)),
      },
      liabilities: {
        currentLiabilities: {
          accountsPayable: Number(apTotal.toFixed(2)),
          totalCurrentLiabilities: Number(currentLiabilities.toFixed(2)),
        },
        longTermLiabilities: Number(longTermLiabilities.toFixed(2)),
        totalLiabilities: Number(totalLiabilities.toFixed(2)),
      },
      equity: {
        retainedEarnings: Number(retainedEarnings.toFixed(2)),
        totalEquity: Number(retainedEarnings.toFixed(2)),
        totalLiabilitiesAndEquity: Number((totalLiabilities + retainedEarnings).toFixed(2)),
      },
    });
  } catch (error: any) {
    console.error("GET /api/reports/balance-sheet error:", error);
    return NextResponse.json({ error: "Failed to generate Balance Sheet" }, { status: 500 });
  }
}
