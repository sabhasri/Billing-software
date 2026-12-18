import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierPaymentEngine } from "@/lib/purchases/SupplierPaymentEngine";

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

    const supplier = await prisma.supplier.findUnique({ where: { id } });
    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store;

    // Find open payables / invoices for allocation
    const openInvoices = await prisma.purchaseInvoice.findMany({
      where: { supplierId: id, outstandingAmount: { gt: 0 }, status: "Posted" },
      orderBy: { invoiceDate: "asc" },
    });

    let remainingToAllocate = amount;
    const allocations: Array<{ purchaseInvoiceId: string; allocatedAmount: number }> = [];

    for (const inv of openInvoices) {
      if (remainingToAllocate <= 0) break;
      const invOutstanding = Number(inv.outstandingAmount);
      const allocAmt = Math.min(remainingToAllocate, invOutstanding);
      allocations.push({
        purchaseInvoiceId: inv.id,
        allocatedAmount: Number(allocAmt.toFixed(2)),
      });
      remainingToAllocate -= allocAmt;
    }

    const payment = await SupplierPaymentEngine.createPayment({
      storeId: store.id || supplier.storeId,
      supplierId: id,
      paymentDate: new Date(),
      paymentMethod: method,
      paymentReference: referenceNo || undefined,
      totalAmount: amount,
      remarks: note || undefined,
      paidBy: user.id,
      status: "Posted",
      allocations,
    });

    const updatedSupplier = await prisma.supplier.findUnique({
      where: { id },
      select: { outstandingPayable: true },
    });

    return NextResponse.json({
      message: "Supplier payment recorded successfully",
      paymentId: payment.id,
      newPayable: Number(updatedSupplier?.outstandingPayable || 0),
      amountPaid: amount,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST Supplier Payment error:", error);
    return NextResponse.json({ error: "Failed to record supplier payment: " + error.message }, { status: 500 });
  }
}
