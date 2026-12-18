import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { z } from "zod";

const closingSchema = z.object({
  cashAccountId: z.string().min(1, "Cash drawer is required"),
  actualCash: z.number().min(0, "Actual cash count must be non-negative"),
  notes: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("cash.close");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = closingSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const data = validation.data;

    const cashAccount = await prisma.cashAccount.findUnique({ where: { id: data.cashAccountId } });
    if (!cashAccount) return NextResponse.json({ error: "Cash drawer account not found" }, { status: 404 });

    const expectedCash = Number(cashAccount.currentBalance);
    const difference = Number((data.actualCash - expectedCash).toFixed(2));

    // Closing-number scheme mirrors the CTX-/REC-/CLO- style voucher numbers used elsewhere in
    // this module (see /api/cash/transaction).
    const year = new Date().getFullYear();
    const closingCount = await prisma.cashClosing.count({ where: { storeId: store.id } });
    const closingNumber = `CLO-${year}-${String(closingCount + 1).padStart(6, "0")}`;

    const result = await prisma.$transaction(async (tx) => {
      const closing = await tx.cashClosing.create({
        data: {
          storeId: store.id,
          cashAccountId: cashAccount.id,
          closingDate: new Date(),
          expectedCash,
          actualCash: data.actualCash,
          difference,
          notes: data.notes ? data.notes.trim() : null,
          performedBy: user.id,
        },
      });

      // Update current balance to actual cash count
      await tx.cashAccount.update({
        where: { id: cashAccount.id },
        data: { currentBalance: data.actualCash },
      });

      // Post the variance to the GL, mirroring how /api/cash/transaction keeps the Cash (1000)
      // GL account in sync with CashAccount.currentBalance for every other cash movement. See
      // BUG-013 in docs/audit/BUG_AND_ERROR_REPORT.md: previously only CashAccount.currentBalance
      // was force-set to the counted amount, with no journal entry explaining the gap — the
      // operational drawer model and the Chart of Accounts would permanently diverge by the
      // variance amount every time a closing had one.
      if (Math.abs(difference) > 0.004) {
        const isOverage = difference > 0;
        const varianceAmt = Number(Math.abs(difference).toFixed(2));

        await postVoucherTransaction({
          storeId: store.id,
          userId: user.id,
          voucherNumber: closingNumber,
          voucherType: "Cash Closing Variance",
          referenceType: "Cash Closing",
          referenceId: closing.id,
          transactionDate: new Date(),
          description: `Cash drawer closing variance for "${cashAccount.cashDrawerName}" — ${isOverage ? "overage" : "shortage"} of ₹${varianceAmt.toFixed(2)}`,
          lines: isOverage
            ? [
                { accountCode: ACCOUNT_CODES.CASH, debit: varianceAmt, credit: 0, description: `Debit ${ACCOUNT_CODES.CASH} Cash for drawer overage` },
                { accountCode: ACCOUNT_CODES.CASH_OVER_SHORT, debit: 0, credit: varianceAmt, description: `Credit ${ACCOUNT_CODES.CASH_OVER_SHORT} Cash Over/Short for drawer overage` },
              ]
            : [
                { accountCode: ACCOUNT_CODES.CASH_OVER_SHORT, debit: varianceAmt, credit: 0, description: `Debit ${ACCOUNT_CODES.CASH_OVER_SHORT} Cash Over/Short for drawer shortage` },
                { accountCode: ACCOUNT_CODES.CASH, debit: 0, credit: varianceAmt, description: `Credit ${ACCOUNT_CODES.CASH} Cash for drawer shortage` },
              ],
          tx,
        });
      }

      await createAuditLog({
        userId: user.id,
        module: "Cash Management",
        action: "Drawer Closing",
        description: `Closed cash drawer "${cashAccount.cashDrawerName}" (Expected: ₹${expectedCash.toFixed(2)}, Actual: ₹${data.actualCash.toFixed(2)}, Diff: ₹${difference.toFixed(2)})`,
        referenceId: closing.id,
        tx,
      });

      return closing;
    });

    return NextResponse.json({
      success: true,
      message: `Cash drawer "${cashAccount.cashDrawerName}" closed successfully. Cash difference: ₹${difference.toFixed(2)}.`,
      closing: result,
    });
  } catch (error: any) {
    console.error("POST /api/cash/closing error:", error);
    return NextResponse.json({ error: "Failed to perform cash closing" }, { status: 500 });
  }
}
