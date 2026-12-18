import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const approveSchema = z.object({
  expenseId: z.string().min(1, "Expense ID is required"),
  remarks: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.approve");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = approveSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { expenseId, remarks } = validation.data;

    const expense = await prisma.expense.findUnique({
      where: { id: expenseId },
      include: { category: true },
    });

    if (!expense) return NextResponse.json({ error: "Expense record not found" }, { status: 404 });
    if (expense.status === "Approved") {
      return NextResponse.json({ error: "Expense is already approved" }, { status: 400 });
    }

    const totalAmount = Number(expense.totalAmount);
    const amount = Number(expense.amount);
    const taxAmount = Number(expense.taxAmount);

    const approved = await prisma.$transaction(async (tx) => {
      const exp = await tx.expense.update({
        where: { id: expense.id },
        data: {
          status: "Approved",
          approvalStatus: "Approved",
          approvedBy: user.id,
          approvedAt: new Date(),
        },
      });

      await tx.expenseApproval.create({
        data: {
          expenseId: expense.id,
          approvedBy: user.id,
          status: "Approved",
          remarks: remarks ? remarks.trim() : null,
          approvedAt: new Date(),
        },
      });

      // Update Cash or Bank Account
      if (expense.paymentMethod === "Cash" && expense.cashAccountId) {
        await tx.cashAccount.update({
          where: { id: expense.cashAccountId },
          data: { currentBalance: { decrement: totalAmount } },
        });
      } else if (expense.paymentMethod !== "Cash" && expense.bankAccountId) {
        await tx.bankAccount.update({
          where: { id: expense.bankAccountId },
          data: { currentBalance: { decrement: totalAmount } },
        });
      }

      // Automatic GL Posting
      const creditCode = expense.paymentMethod === "Cash" ? "1000" : "1010";
      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: expense.expenseNumber,
        voucherType: "Expense Voucher",
        referenceType: "Expense Approval",
        referenceId: expense.id,
        transactionDate: new Date(),
        description: `Approved Expense #${expense.expenseNumber}: ${expense.category.name}`,
        lines: [
          { accountCode: "5100", debit: amount, credit: 0, description: `Debit 5100 Expense (${expense.category.name})` },
          ...(taxAmount > 0 ? [{ accountCode: "2200", debit: taxAmount, credit: 0, description: `Debit 2200 Tax Input` }] : []),
          { accountCode: creditCode, debit: 0, credit: totalAmount, description: `Credit ${creditCode} for Expense` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Expense Management",
        action: "Expense Approved",
        description: `Approved expense #${expense.expenseNumber} of ₹${totalAmount.toFixed(2)}`,
        referenceId: expense.id,
        tx,
      });

      return exp;
    });

    return NextResponse.json({
      success: true,
      message: `Expense #${expense.expenseNumber} approved and posted to General Ledger.`,
      expense: approved,
    });
  } catch (error: any) {
    console.error("POST /api/expenses/approve error:", error);
    return NextResponse.json({ error: error.message || "Failed to approve expense" }, { status: 400 });
  }
}
