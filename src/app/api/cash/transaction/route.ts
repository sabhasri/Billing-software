import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const transactionSchema = z.object({
  accountType: z.enum(["Cash Drawer", "Bank Account"]),
  accountId: z.string().min(1, "Account ID is required"),
  transactionType: z.enum(["Cash In", "Cash Out", "Deposit", "Withdrawal", "Adjustment", "Expense Payment"]),
  amount: z.number().positive("Transaction amount must be greater than zero"),
  description: z.string().optional().nullable(),
  referenceType: z.string().optional().nullable(),
  referenceId: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("cash.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = transactionSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const data = validation.data;

    // Generate Transaction Number CTX-2026-000001
    const year = new Date().getFullYear();
    const count = await prisma.cashTransaction.count({ where: { storeId: store.id } });
    const transactionNumber = `CTX-${year}-${String(count + 1).padStart(6, "0")}`;

    const isCredit = data.transactionType === "Cash In" || data.transactionType === "Deposit";

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Transaction record
      const transaction = await tx.cashTransaction.create({
        data: {
          storeId: store.id,
          transactionNumber,
          accountType: data.accountType,
          accountId: data.accountId,
          transactionType: data.transactionType,
          amount: data.amount,
          referenceType: data.referenceType ? data.referenceType.trim() : null,
          referenceId: data.referenceId ? data.referenceId.trim() : null,
          description: data.description ? data.description.trim() : null,
          performedBy: user.id,
        },
      });

      // 2. Update Account Balance
      if (data.accountType === "Cash Drawer") {
        const cashAcc = await tx.cashAccount.findUnique({ where: { id: data.accountId } });
        if (!cashAcc) throw new Error("Cash drawer account not found");

        const newBal = isCredit
          ? Number(cashAcc.currentBalance) + data.amount
          : Number(cashAcc.currentBalance) - data.amount;

        if (!isCredit && newBal < 0) {
          throw new Error(`Insufficient funds in cash drawer "${cashAcc.cashDrawerName}". Current balance: ₹${Number(cashAcc.currentBalance).toFixed(2)}`);
        }

        await tx.cashAccount.update({
          where: { id: data.accountId },
          data: { currentBalance: newBal },
        });
      } else {
        const bankAcc = await tx.bankAccount.findUnique({ where: { id: data.accountId } });
        if (!bankAcc) throw new Error("Bank account not found");

        const newBal = isCredit
          ? Number(bankAcc.currentBalance) + data.amount
          : Number(bankAcc.currentBalance) - data.amount;

        await tx.bankAccount.update({
          where: { id: data.accountId },
          data: { currentBalance: newBal },
        });
      }

      // 3. Automatic GL Posting
      let debitCode = "1000";
      let creditCode = "4000";

      if (data.transactionType === "Cash In") {
        debitCode = data.accountType === "Cash Drawer" ? "1000" : "1010";
        creditCode = "4200"; // Other Income
      } else if (data.transactionType === "Cash Out" || data.transactionType === "Expense Payment") {
        debitCode = "5100"; // Operating Expense
        creditCode = data.accountType === "Cash Drawer" ? "1000" : "1010";
      } else if (data.transactionType === "Deposit") {
        debitCode = "1010"; // Bank Account
        creditCode = "1000"; // Cash Account
      } else if (data.transactionType === "Withdrawal") {
        debitCode = "1000"; // Cash Account
        creditCode = "1010"; // Bank Account
      }

      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: transactionNumber,
        voucherType: data.transactionType === "Deposit" || data.transactionType === "Withdrawal" ? "Contra" : "Cash Voucher",
        referenceType: "Cash Transaction",
        referenceId: transaction.id,
        transactionDate: new Date(),
        description: data.description || `${data.transactionType} of ₹${data.amount.toFixed(2)}`,
        lines: [
          { accountCode: debitCode, debit: data.amount, credit: 0, description: `Debit ${debitCode}` },
          { accountCode: creditCode, debit: 0, credit: data.amount, description: `Credit ${creditCode}` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Cash Management",
        action: data.transactionType,
        description: `Executed ${data.transactionType} #${transactionNumber} of ₹${data.amount.toFixed(2)}`,
        referenceId: transaction.id,
        tx,
      });

      return transaction;
    });

    return NextResponse.json({
      success: true,
      message: `Transaction #${transactionNumber} completed and posted to GL.`,
      transaction: result,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/cash/transaction error:", error);
    return NextResponse.json({ error: error.message || "Failed to process cash transaction" }, { status: 400 });
  }
}
