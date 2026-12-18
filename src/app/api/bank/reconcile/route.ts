import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const reconcileSchema = z.object({
  bankAccountId: z.string().min(1, "Bank account is required"),
  statementDate: z.string().min(1, "Statement date is required"),
  openingBalance: z.number().default(0),
  closingBalance: z.number("Statement closing balance is required"),
  remarks: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("banks.reconcile");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = reconcileSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const data = validation.data;

    const bankAccount = await prisma.bankAccount.findUnique({ where: { id: data.bankAccountId } });
    if (!bankAccount) return NextResponse.json({ error: "Bank account not found" }, { status: 404 });

    const systemBalance = Number(bankAccount.currentBalance);
    const difference = Number((data.closingBalance - systemBalance).toFixed(2));
    const status = difference === 0 ? "Reconciled" : "Flagged";

    const result = await prisma.$transaction(async (tx) => {
      const reconciliation = await tx.bankReconciliation.create({
        data: {
          storeId: store.id,
          bankAccountId: bankAccount.id,
          statementDate: new Date(data.statementDate),
          openingBalance: data.openingBalance,
          closingBalance: data.closingBalance,
          systemBalance,
          difference,
          status,
          remarks: data.remarks ? data.remarks.trim() : null,
          reconciledBy: user.id,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Bank Management",
        action: "Reconciliation Completed",
        description: `Reconciled "${bankAccount.bankName}" statement of ₹${data.closingBalance.toFixed(2)} (Diff: ₹${difference.toFixed(2)}, Status: ${status})`,
        referenceId: reconciliation.id,
        tx,
      });

      return reconciliation;
    });

    return NextResponse.json({
      success: true,
      message: `Bank reconciliation completed with status "${status}". Difference: ₹${difference.toFixed(2)}.`,
      reconciliation: result,
    });
  } catch (error: any) {
    console.error("POST /api/bank/reconcile error:", error);
    return NextResponse.json({ error: "Failed to perform bank reconciliation" }, { status: 500 });
  }
}
