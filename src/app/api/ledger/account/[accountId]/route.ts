import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ accountId: string }> }
) {
  try {
    const denied = await requirePermission("ledger.view");
    if (denied) return denied;

    const { accountId } = await params;
    const account = await prisma.account.findUnique({ where: { id: accountId } });
    if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const where: any = { accountId: account.id, status: "Posted" };
    if (startDate || endDate) {
      where.transactionDate = {};
      if (startDate) where.transactionDate.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        where.transactionDate.lte = eDate;
      }
    }

    const entries = await prisma.ledgerEntry.findMany({
      where,
      orderBy: [{ transactionDate: "asc" }, { createdAt: "asc" }],
      include: { user: { select: { name: true } } },
    });

    let runningBal = Number(account.openingBalance);
    let totalDebit = 0;
    let totalCredit = 0;

    const mapped = entries.map((e) => {
      const d = Number(e.debit);
      const c = Number(e.credit);
      totalDebit += d;
      totalCredit += c;

      if (account.accountType === "Assets" || account.accountType === "Expenses") {
        runningBal += d - c;
      } else {
        runningBal += c - d;
      }

      return {
        id: e.id,
        voucherNumber: e.voucherNumber,
        voucherType: e.voucherType,
        transactionDate: e.transactionDate.toISOString().split("T")[0],
        debit: d,
        credit: c,
        runningBalance: Number(runningBal.toFixed(2)),
        description: e.description || "",
        userName: e.user ? e.user.name : "System",
      };
    });

    return NextResponse.json({
      account: {
        id: account.id,
        accountCode: account.accountCode,
        accountName: account.accountName,
        accountType: account.accountType,
        accountGroup: account.accountGroup,
        openingBalance: Number(account.openingBalance),
        currentBalance: Number(account.currentBalance),
      },
      summary: {
        totalDebits: Number(totalDebit.toFixed(2)),
        totalCredits: Number(totalCredit.toFixed(2)),
        closingBalance: Number(runningBal.toFixed(2)),
      },
      entries: mapped,
    });
  } catch (error: any) {
    console.error("GET /api/ledger/account/:accountId error:", error);
    return NextResponse.json({ error: "Failed to fetch account ledger" }, { status: 500 });
  }
}
