import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const rejectSchema = z.object({
  expenseId: z.string().min(1, "Expense ID is required"),
  remarks: z.string().min(1, "Rejection remarks are required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.reject");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = rejectSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { expenseId, remarks } = validation.data;

    const expense = await prisma.expense.findUnique({ where: { id: expenseId } });
    if (!expense) return NextResponse.json({ error: "Expense record not found" }, { status: 404 });

    const rejected = await prisma.$transaction(async (tx) => {
      const exp = await tx.expense.update({
        where: { id: expense.id },
        data: {
          status: "Rejected",
          approvalStatus: "Rejected",
        },
      });

      await tx.expenseApproval.create({
        data: {
          expenseId: expense.id,
          approvedBy: user.id,
          status: "Rejected",
          remarks: remarks.trim(),
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Expense Management",
        action: "Expense Rejected",
        description: `Rejected expense #${expense.expenseNumber} (Reason: ${remarks.trim()})`,
        referenceId: expense.id,
        tx,
      });

      return exp;
    });

    return NextResponse.json({
      success: true,
      message: `Expense #${expense.expenseNumber} rejected.`,
      expense: rejected,
    });
  } catch (error: any) {
    console.error("POST /api/expenses/reject error:", error);
    return NextResponse.json({ error: "Failed to reject expense" }, { status: 500 });
  }
}
