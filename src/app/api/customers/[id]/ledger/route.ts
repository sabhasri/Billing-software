import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("receivables.view");
    if (denied) return denied;

    const { id } = await params;
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        receivables: {
          orderBy: { invoiceDate: "desc" },
          include: { allocations: { include: { payment: true } } },
        },
        customerPayments: {
          orderBy: { paymentDate: "desc" },
        },
      },
    });

    if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

    const totalInvoices = customer.receivables.reduce((acc, r) => acc + Number(r.invoiceAmount), 0);
    const totalPaid = customer.receivables.reduce((acc, r) => acc + Number(r.amountPaid), 0);
    const totalOutstanding = customer.receivables.reduce((acc, r) => acc + Number(r.amountOutstanding), 0);

    const now = new Date();
    let current = 0;
    let days1_30 = 0;
    let days31_60 = 0;
    let days61_90 = 0;
    let days91_180 = 0;
    let days180Plus = 0;

    for (const r of customer.receivables) {
      if (Number(r.amountOutstanding) > 0) {
        const out = Number(r.amountOutstanding);
        const due = new Date(r.dueDate);
        const days = Math.max(0, Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));

        if (days === 0) current += out;
        else if (days <= 30) days1_30 += out;
        else if (days <= 60) days31_60 += out;
        else if (days <= 90) days61_90 += out;
        else if (days <= 180) days91_180 += out;
        else days180Plus += out;
      }
    }

    return NextResponse.json({
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        creditLimit: Number(customer.creditLimit),
        outstandingCredit: Number(customer.outstandingCredit),
      },
      summary: {
        totalInvoices: Number(totalInvoices.toFixed(2)),
        totalPaid: Number(totalPaid.toFixed(2)),
        totalOutstanding: Number(totalOutstanding.toFixed(2)),
        openInvoicesCount: customer.receivables.filter((r) => Number(r.amountOutstanding) > 0).length,
      },
      aging: {
        current: Number(current.toFixed(2)),
        days1_30: Number(days1_30.toFixed(2)),
        days31_60: Number(days31_60.toFixed(2)),
        days61_90: Number(days61_90.toFixed(2)),
        days91_180: Number(days91_180.toFixed(2)),
        days180Plus: Number(days180Plus.toFixed(2)),
      },
      receivables: customer.receivables.map((r) => ({
        id: r.id,
        invoiceNumber: r.invoiceNumber,
        invoiceDate: r.invoiceDate.toISOString().split("T")[0],
        dueDate: r.dueDate.toISOString().split("T")[0],
        creditTerms: r.creditTerms,
        invoiceAmount: Number(r.invoiceAmount),
        amountPaid: Number(r.amountPaid),
        amountOutstanding: Number(r.amountOutstanding),
        status: r.status,
      })),
      payments: customer.customerPayments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        paymentDate: p.paymentDate.toISOString().split("T")[0],
        paymentMethod: p.paymentMethod,
        amount: Number(p.amount),
        referenceNumber: p.referenceNumber || "—",
      })),
    });
  } catch (error: any) {
    console.error("GET /api/customers/:id/ledger error:", error);
    return NextResponse.json({ error: "Failed to fetch customer ledger" }, { status: 500 });
  }
}
