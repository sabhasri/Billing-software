import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const writeOffSchema = z.object({
  payableId: z.string().min(1, "Payable ID is required"),
  amount: z.number().positive("Write off amount must be positive").optional(),
  reason: z.string().min(1, "Write off reason is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("payables.writeoff");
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

    const { payableId, amount, reason } = validation.data;

    const payable = await prisma.supplierPayable.findUnique({
      where: { id: payableId },
      include: { supplier: true },
    });

    if (!payable) return NextResponse.json({ error: "Supplier payable bill not found" }, { status: 404 });

    const outAmt = Number(payable.amountOutstanding);
    if (outAmt <= 0) return NextResponse.json({ error: "Bill is already fully paid or settled" }, { status: 400 });

    const writeOffAmt = amount ? Math.min(amount, outAmt) : outAmt;
    const writeOffVoucherNo = `WO-AP-${payable.billNumber}`;

    const updated = await prisma.$transaction(async (tx) => {
      const newOutstanding = outAmt - writeOffAmt;
      const newStatus = newOutstanding <= 0 ? "Written Off" : "Partially Paid";

      const pay = await tx.supplierPayable.update({
        where: { id: payableId },
        data: {
          amountOutstanding: newOutstanding,
          status: newStatus,
          notes: payable.notes ? `${payable.notes} | Written Off: ${reason}` : `Written Off: ${reason}`,
        },
      });

      // Update supplier credit balance
      await tx.supplier.update({
        where: { id: payable.supplierId },
        data: { outstandingPayable: { decrement: writeOffAmt } },
      });

      // Automatic GL Posting: Debit Accounts Payable (2000), Credit Other Income (4200 or 4000)
      let incomeAcc = await tx.account.findFirst({
        where: { storeId: store.id, accountCode: "4200" },
      });
      if (!incomeAcc) {
        incomeAcc = await tx.account.findFirst({
          where: { storeId: store.id, accountCode: "4000" },
        });
      }

      const creditCode = incomeAcc ? incomeAcc.accountCode : "4200";

      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: writeOffVoucherNo,
        voucherType: "Income Voucher",
        referenceType: "Supplier Write Off",
        referenceId: payable.id,
        transactionDate: new Date(),
        supplierId: payable.supplierId,
        description: `Supplier Payable Write-off for Bill #${payable.billNumber} (Reason: ${reason})`,
        lines: [
          { accountCode: "2000", debit: writeOffAmt, credit: 0, description: `Debit 2000 Accounts Payable` },
          { accountCode: creditCode, debit: 0, credit: writeOffAmt, description: `Credit ${creditCode} Other Income` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Payable",
        action: "Write Off",
        description: `Wrote off ₹${writeOffAmt.toFixed(2)} on bill #${payable.billNumber} for ${payable.supplier.name} (Reason: ${reason})`,
        referenceId: payable.id,
        tx,
      });

      return pay;
    });

    return NextResponse.json({
      success: true,
      message: `Bill #${payable.billNumber} written off by ₹${writeOffAmt.toFixed(2)} and posted to General Ledger.`,
      payable: updated,
    });
  } catch (error: any) {
    console.error("POST /api/payables/writeoff error:", error);
    return NextResponse.json({ error: error.message || "Failed to execute payable write off" }, { status: 400 });
  }
}
