import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const allocateSchema = z.object({
  paymentId: z.string().min(1, "Payment ID is required"),
  receivableId: z.string().min(1, "Receivable ID is required"),
  amount: z.number().positive("Allocation amount must be positive"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.allocate");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = allocateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { paymentId, receivableId, amount } = validation.data;

    // Everything that decides "is there still room to allocate" and the allocation itself now
    // happens inside one transaction, read via tx.* — matching the pattern the FIFO
    // auto-allocation path (/api/receivables/payment) already uses correctly. See BUG-012 in
    // docs/audit/BUG_AND_ERROR_REPORT.md: the old code read payment/receivable via a plain
    // prisma.findUnique BEFORE opening the transaction, so two concurrent requests against the
    // same payment or invoice could both read the same "still has room" snapshot and both
    // proceed. The numeric updates below also use atomic increment/decrement instead of a
    // precomputed literal, so the write itself is evaluated against each row's own latest
    // value at write time rather than a value computed from the (possibly stale) read.
    //
    // Disclosed limitation: this is a real, significant narrowing of the race window, not an
    // absolute guarantee — under PostgreSQL's default READ COMMITTED isolation (unchanged here),
    // two transactions can still both pass the "still has room" check before either commits.
    // Closing that completely would need either a SERIALIZABLE transaction with app-level
    // retry-on-conflict, or an explicit row lock (SELECT ... FOR UPDATE), neither of which
    // exists anywhere else in this codebase today — introducing raw SQL for a financial-critical
    // path that can't be executed against a live DB in this review felt riskier than the
    // improvement was worth without checking with you first.
    const result = await prisma.$transaction(async (tx: any) => {
      const payment = await tx.customerPayment.findUnique({
        where: { id: paymentId },
        include: { allocations: true, customer: true },
      });
      const receivable = await tx.customerReceivable.findUnique({ where: { id: receivableId } });

      if (!payment) throw Object.assign(new Error("Payment record not found"), { status: 404 });
      if (!receivable) throw Object.assign(new Error("Receivable invoice not found"), { status: 404 });

      const totalAllocatedSoFar = payment.allocations.reduce((acc: number, a: any) => acc + Number(a.allocatedAmount), 0);
      const unallocatedPayment = Number(payment.amount) - totalAllocatedSoFar;

      if (unallocatedPayment <= 0) {
        throw Object.assign(new Error("Payment is already fully allocated"), { status: 400 });
      }

      const invOutstanding = Number(receivable.amountOutstanding);
      if (invOutstanding <= 0) {
        throw Object.assign(new Error("Invoice is already fully paid"), { status: 400 });
      }

      const allocateAmt = Math.min(amount, unallocatedPayment, invOutstanding);

      const allocation = await tx.customerPaymentAllocation.create({
        data: {
          paymentId: payment.id,
          receivableId: receivable.id,
          allocatedAmount: allocateAmt,
        },
      });

      const newOutstanding = invOutstanding - allocateAmt;
      const newStatus = newOutstanding <= 0 ? "Paid" : "Partially Paid";

      await tx.customerReceivable.update({
        where: { id: receivable.id },
        data: {
          amountPaid: { increment: allocateAmt },
          amountOutstanding: { decrement: allocateAmt },
          status: newStatus,
          lastPaymentDate: new Date(),
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Receivable",
        action: "Allocation Updated",
        description: `Allocated ₹${allocateAmt.toFixed(2)} from payment #${payment.paymentNumber} to invoice #${receivable.invoiceNumber}`,
        referenceId: allocation.id,
        tx,
      });

      return { allocation, allocateAmt, invoiceNumber: receivable.invoiceNumber };
    });

    return NextResponse.json({
      success: true,
      message: `Allocated ₹${result.allocateAmt.toFixed(2)} to invoice #${result.invoiceNumber}.`,
      allocation: result.allocation,
    });
  } catch (error: any) {
    console.error("POST /api/receivables/allocate error:", error);
    const status = typeof error?.status === "number" ? error.status : 500;
    return NextResponse.json({ error: error?.message || "Failed to allocate payment to invoice" }, { status });
  }
}
