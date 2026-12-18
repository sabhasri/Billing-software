import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const writeOffSchema = z.object({
  receivableId: z.string().min(1, "Receivable ID is required"),
  amount: z.number().positive("Write off amount must be positive").optional(),
  reason: z.string().min(1, "Write off reason is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.writeoff");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = writeOffSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { receivableId, amount, reason } = validation.data;

    const receivable = await prisma.customerReceivable.findUnique({
      where: { id: receivableId },
      include: { customer: true },
    });

    if (!receivable) return NextResponse.json({ error: "Receivable invoice not found" }, { status: 404 });

    const outAmt = Number(receivable.amountOutstanding);
    if (outAmt <= 0) return NextResponse.json({ error: "Invoice is already fully paid or settled" }, { status: 400 });

    const writeOffAmt = amount ? Math.min(amount, outAmt) : outAmt;
    const writeOffVoucherNo = `WO-${receivable.invoiceNumber}`;

    const updated = await prisma.$transaction(async (tx) => {
      const newOutstanding = outAmt - writeOffAmt;
      const newStatus = newOutstanding <= 0 ? "Written Off" : "Partially Paid";

      const rec = await tx.customerReceivable.update({
        where: { id: receivableId },
        data: {
          amountOutstanding: newOutstanding,
          status: newStatus,
          notes: receivable.notes ? `${receivable.notes} | Written Off: ${reason}` : `Written Off: ${reason}`,
        },
      });

      // Update customer credit
      await tx.customer.update({
        where: { id: receivable.customerId },
        data: { outstandingCredit: { decrement: writeOffAmt } },
      });

      // Automatic GL Posting: Debit Bad Debt Expense (5900 or 5000), Credit Accounts Receivable (1100)
      let badDebtAcc = await tx.account.findFirst({
        where: { storeId: store.id, accountCode: "5900" },
      });
      if (!badDebtAcc) {
        badDebtAcc = await tx.account.findFirst({
          where: { storeId: store.id, accountCode: "5000" },
        });
      }

      const badDebtCode = badDebtAcc ? badDebtAcc.accountCode : "5000";

      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: writeOffVoucherNo,
        voucherType: "Expense Voucher",
        referenceType: "Write Off",
        referenceId: receivable.id,
        transactionDate: new Date(),
        customerId: receivable.customerId,
        description: `Bad Debt Write-off for Invoice #${receivable.invoiceNumber} (Reason: ${reason})`,
        lines: [
          { accountCode: badDebtCode, debit: writeOffAmt, credit: 0, description: `Debit ${badDebtCode} Bad Debt Expense` },
          { accountCode: "1100", debit: 0, credit: writeOffAmt, description: `Credit 1100 Accounts Receivable` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Receivable",
        action: "Write Off",
        description: `Wrote off ₹${writeOffAmt.toFixed(2)} on invoice #${receivable.invoiceNumber} for ${receivable.customer.name} (Reason: ${reason})`,
        referenceId: receivable.id,
        tx,
      });

      return rec;
    });

    return NextResponse.json({
      success: true,
      message: `Invoice #${receivable.invoiceNumber} written off by ₹${writeOffAmt.toFixed(2)} and posted to Bad Debt Expense.`,
      receivable: updated,
    });
  } catch (error: any) {
    console.error("POST /api/receivables/writeoff error:", error);
    return NextResponse.json({ error: error.message || "Failed to execute write off" }, { status: 400 });
  }
}
