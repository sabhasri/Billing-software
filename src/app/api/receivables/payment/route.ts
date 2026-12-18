import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const paymentSchema = z.object({
  customerId: z.string().min(1, "Customer is required"),
  amount: z.number().positive("Payment amount must be greater than zero"),
  paymentMethod: z.enum(["Cash", "Bank Transfer", "Cheque", "UPI", "Credit Card", "Debit Card", "Wallet"]).default("Cash"),
  referenceNumber: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  receivableId: z.string().optional().nullable(), // Optional specific invoice allocation
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.payment");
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

    const customer = await prisma.customer.findUnique({ where: { id: data.customerId } });
    if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

    // Generate Payment Number REC-2026-000001
    const year = new Date().getFullYear();
    const count = await prisma.customerPayment.count({ where: { storeId: store.id } });
    const paymentNumber = `REC-${year}-${String(count + 1).padStart(6, "0")}`;

    const paymentResult = await prisma.$transaction(async (tx) => {
      // 1. Create Payment Record
      const payment = await tx.customerPayment.create({
        data: {
          storeId: store.id,
          customerId: customer.id,
          paymentNumber,
          paymentDate: new Date(),
          paymentMethod: data.paymentMethod,
          referenceNumber: data.referenceNumber ? data.referenceNumber.trim() : null,
          amount: data.amount,
          remarks: data.remarks ? data.remarks.trim() : null,
          receivedBy: user.id,
        },
      });

      let remainingToAllocate = data.amount;

      // 2. Fetch Open Receivables (Specific invoice or FIFO oldest first)
      let openReceivables: any[] = [];
      if (data.receivableId) {
        const target = await tx.customerReceivable.findUnique({ where: { id: data.receivableId } });
        if (target) openReceivables = [target];
      } else {
        openReceivables = await tx.customerReceivable.findMany({
          where: {
            storeId: store.id,
            customerId: customer.id,
            amountOutstanding: { gt: 0 },
            status: { in: ["Open", "Partially Paid", "Overdue"] },
          },
          orderBy: { dueDate: "asc" },
        });
      }

      // 3. FIFO Payment Allocation
      for (const rec of openReceivables) {
        if (remainingToAllocate <= 0) break;

        const out = Number(rec.amountOutstanding);
        const allocate = Math.min(remainingToAllocate, out);

        const newPaid = Number(rec.amountPaid) + allocate;
        const newOutstanding = out - allocate;
        const newStatus = newOutstanding <= 0 ? "Paid" : "Partially Paid";

        await tx.customerPaymentAllocation.create({
          data: {
            paymentId: payment.id,
            receivableId: rec.id,
            allocatedAmount: allocate,
          },
        });

        await tx.customerReceivable.update({
          where: { id: rec.id },
          data: {
            amountPaid: newPaid,
            amountOutstanding: newOutstanding,
            status: newStatus,
            lastPaymentDate: new Date(),
          },
        });

        remainingToAllocate -= allocate;
      }

      // 4. Update Customer Outstanding Credit Balance
      const totalApplied = data.amount - Math.max(0, remainingToAllocate);
      await tx.customer.update({
        where: { id: customer.id },
        data: { outstandingCredit: { decrement: totalApplied } },
      });

      // 5. Automatic General Ledger Posting (Debit Cash/Bank, Credit Accounts Receivable)
      const debitAccountCode = data.paymentMethod === "Cash" ? "1000" : "1010";
      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: paymentNumber,
        voucherType: "Receipt",
        referenceType: "Customer Payment",
        referenceId: payment.id,
        transactionDate: new Date(),
        customerId: customer.id,
        description: `Customer Receipt #${paymentNumber} from ${customer.name} (${data.paymentMethod})`,
        lines: [
          { accountCode: debitAccountCode, debit: data.amount, credit: 0, description: `Debit ${debitAccountCode} for Receipt #${paymentNumber}` },
          { accountCode: "1100", debit: 0, credit: data.amount, description: `Credit 1100 Accounts Receivable for Receipt #${paymentNumber}` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Receivable",
        action: "Payment Received",
        description: `Received customer payment #${paymentNumber} of ₹${data.amount.toFixed(2)} from ${customer.name}`,
        referenceId: payment.id,
        tx,
      });

      return payment;
    });

    return NextResponse.json({
      success: true,
      message: `Customer payment #${paymentNumber} received and allocated successfully.`,
      payment: paymentResult,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/receivables/payment error:", error);
    return NextResponse.json({ error: error.message || "Failed to process customer payment" }, { status: 400 });
  }
}
