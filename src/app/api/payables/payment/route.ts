import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const paymentSchema = z.object({
  supplierId: z.string().min(1, "Supplier is required"),
  amount: z.number().positive("Payment amount must be greater than zero"),
  paymentMethod: z.enum(["Bank Transfer", "Cheque", "Cash", "UPI", "Credit Card", "Debit Card"]).default("Bank Transfer"),
  referenceNumber: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  payableId: z.string().optional().nullable(), // Optional specific bill allocation
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("payables.payment");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = paymentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier) return NextResponse.json({ error: "Supplier not found" }, { status: 404 });

    // Generate Payment Number PAY-2026-000001
    const year = new Date().getFullYear();
    const count = await prisma.supplierPayment.count({ where: { storeId: store.id } });
    const paymentNumber = `PAY-${year}-${String(count + 1).padStart(6, "0")}`;

    const paymentResult = await prisma.$transaction(async (tx) => {
      // 1. Create Supplier Payment Record
      const payment = await tx.supplierPayment.create({
        data: {
          storeId: store.id,
          supplierId: supplier.id,
          paymentNumber,
          paymentDate: new Date(),
          paymentMethod: data.paymentMethod,
          referenceNumber: data.referenceNumber ? data.referenceNumber.trim() : null,
          amount: data.amount,
          remarks: data.remarks ? data.remarks.trim() : null,
          paidBy: user.id,
        },
      });

      let remainingToAllocate = data.amount;

      // 2. Fetch Open Payables (Specific bill or FIFO oldest first)
      let openPayables: any[] = [];
      if (data.payableId) {
        const target = await tx.supplierPayable.findUnique({ where: { id: data.payableId } });
        if (target) openPayables = [target];
      } else {
        openPayables = await tx.supplierPayable.findMany({
          where: {
            storeId: store.id,
            supplierId: supplier.id,
            amountOutstanding: { gt: 0 },
            status: { in: ["Open", "Partially Paid", "Overdue"] },
          },
          orderBy: { dueDate: "asc" },
        });
      }

      // 3. FIFO Payment Allocation
      for (const pay of openPayables) {
        if (remainingToAllocate <= 0) break;

        const out = Number(pay.amountOutstanding);
        const allocate = Math.min(remainingToAllocate, out);

        const newPaid = Number(pay.amountPaid) + allocate;
        const newOutstanding = out - allocate;
        const newStatus = newOutstanding <= 0 ? "Paid" : "Partially Paid";

        await tx.supplierPaymentAllocation.create({
          data: {
            supplierPaymentId: payment.id,
            payableId: pay.id,
            allocatedAmount: allocate,
          },
        });

        await tx.supplierPayable.update({
          where: { id: pay.id },
          data: {
            amountPaid: newPaid,
            amountOutstanding: newOutstanding,
            status: newStatus,
            lastPaymentDate: new Date(),
          },
        });

        remainingToAllocate -= allocate;
      }

      // 4. Update Supplier Outstanding Balance
      const totalApplied = data.amount - Math.max(0, remainingToAllocate);
      await tx.supplier.update({
        where: { id: supplier.id },
        data: { outstandingPayable: { decrement: totalApplied } },
      });

      // 5. Automatic General Ledger Posting (Debit 2000 Accounts Payable, Credit Cash/Bank)
      const creditAccountCode = data.paymentMethod === "Cash" ? "1000" : "1010";
      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: paymentNumber,
        voucherType: "Payment",
        referenceType: "Supplier Payment",
        referenceId: payment.id,
        transactionDate: new Date(),
        supplierId: supplier.id,
        description: `Supplier Payment #${paymentNumber} to ${supplier.name} (${data.paymentMethod})`,
        lines: [
          { accountCode: "2000", debit: data.amount, credit: 0, description: `Debit 2000 Accounts Payable for Payment #${paymentNumber}` },
          { accountCode: creditAccountCode, debit: 0, credit: data.amount, description: `Credit ${creditAccountCode} for Payment #${paymentNumber}` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Payable",
        action: "Supplier Paid",
        description: `Made supplier payment #${paymentNumber} of ₹${data.amount.toFixed(2)} to ${supplier.name}`,
        referenceId: payment.id,
        tx,
      });

      return payment;
    });

    return NextResponse.json({
      success: true,
      message: `Supplier payment #${paymentNumber} processed and allocated successfully.`,
      payment: paymentResult,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/payables/payment error:", error);
    return NextResponse.json({ error: error.message || "Failed to process supplier payment" }, { status: 400 });
  }
}
