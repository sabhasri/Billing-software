import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const paymentSchema = z.object({
  method: z.enum(["Cash", "UPI", "Card", "Bank Transfer"]),
  amount: z.number().positive("Amount must be positive"),
  referenceNo: z.string().optional().nullable(),
  note: z.string().optional().nullable(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();
    const validation = paymentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { method, amount, referenceNo, note } = validation.data;

    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 500 });
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const currentOutstanding = Number(customer.outstandingCredit);

    // Overpayment Protection Safeguard (Step 23.3 Requirement 7)
    if (currentOutstanding <= 0) {
      return NextResponse.json(
        { error: "Customer has no outstanding balance to pay." },
        { status: 400 }
      );
    }

    if (amount > currentOutstanding) {
      return NextResponse.json(
        { error: `Payment amount (₹${amount.toFixed(2)}) cannot exceed current outstanding balance (₹${currentOutstanding.toFixed(2)}).` },
        { status: 400 }
      );
    }

    const newOutstanding = Number((currentOutstanding - amount).toFixed(2));
    const refNumber = referenceNo || `PAY-${Date.now().toString().slice(-6)}`;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Record payment in Payments table
      const payment = await tx.payment.create({
        data: {
          storeId: store.id,
          direction: "Inward",
          customerId: id,
          method,
          amount,
          referenceNo: refNumber,
          notes: note || `Payment received from ${customer.name}`,
          userId: user.id,
        },
      });

      // 2. Update customer outstanding credit
      await tx.customer.update({
        where: { id },
        data: { outstandingCredit: newOutstanding },
      });

      // 3. Add Customer Ledger Entry
      await tx.customerLedger.create({
        data: {
          customerId: id,
          referenceType: "Customer Payment",
          referenceNo: refNumber,
          description: note || `Payment received - ${method}`,
          credit: amount,
          debit: 0,
          balance: newOutstanding,
        },
      });

      // 4. Allocate payment to open Customer Receivables (FIFO order)
      const openReceivables = await tx.customerReceivable.findMany({
        where: { customerId: id, status: { in: ["Open", "Partial"] } },
        orderBy: { invoiceDate: "asc" },
      });

      let remainingPayment = amount;
      for (const rec of openReceivables) {
        if (remainingPayment <= 0) break;
        const currentOut = Number(rec.amountOutstanding);
        const toApply = Math.min(remainingPayment, currentOut);
        const newPaid = Number(rec.amountPaid) + toApply;
        const newRecOut = Number((currentOut - toApply).toFixed(2));
        const newStatus = newRecOut <= 0 ? "Paid" : "Partial";

        await tx.customerReceivable.update({
          where: { id: rec.id },
          data: {
            amountPaid: newPaid,
            amountOutstanding: newRecOut,
            status: newStatus,
          },
        });

        remainingPayment -= toApply;
      }

      await createAuditLog({
        userId: user.id,
        module: "Customer",
        action: "Payment Received",
        description: `Payment of ₹${amount.toFixed(2)} received from customer "${customer.name}" via ${method}`,
        referenceId: payment.id,
        tx,
      });

      return payment;
    });

    return NextResponse.json(
      {
        message: "Payment recorded successfully",
        paymentId: result.id,
        previousOutstanding: currentOutstanding,
        newOutstanding,
        amountPaid: amount,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Customer Payment error:", error);
    return NextResponse.json({ error: "Failed to record payment" }, { status: 500 });
  }
}
