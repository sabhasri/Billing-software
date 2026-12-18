import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("payables.view");
    if (denied) return denied;

    const { id } = await params;
    const supplier = await prisma.supplier.findUnique({
      where: { id },
      include: {
        payables: {
          orderBy: { billDate: "desc" },
          include: { allocations: { include: { payment: true } } },
        },
        supplierPayments: {
          orderBy: { paymentDate: "desc" },
        },
      },
    });

    if (!supplier) return NextResponse.json({ error: "Supplier not found" }, { status: 404 });

    const totalBills = supplier.payables.reduce((acc, p) => acc + Number(p.billAmount), 0);
    const totalPaid = supplier.payables.reduce((acc, p) => acc + Number(p.amountPaid), 0);
    const totalOutstanding = supplier.payables.reduce((acc, p) => acc + Number(p.amountOutstanding), 0);

    const now = new Date();
    let current = 0;
    let days1_30 = 0;
    let days31_60 = 0;
    let days61_90 = 0;
    let days91_180 = 0;
    let days180Plus = 0;

    for (const p of supplier.payables) {
      if (Number(p.amountOutstanding) > 0) {
        const out = Number(p.amountOutstanding);
        const due = new Date(p.dueDate);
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
      supplier: {
        id: supplier.id,
        name: supplier.name,
        phone: supplier.phone,
        email: supplier.email,
        contactPerson: supplier.contactPerson,
        outstandingPayable: Number(supplier.outstandingPayable),
      },
      summary: {
        totalBills: Number(totalBills.toFixed(2)),
        totalPaid: Number(totalPaid.toFixed(2)),
        totalOutstanding: Number(totalOutstanding.toFixed(2)),
        openBillsCount: supplier.payables.filter((p) => Number(p.amountOutstanding) > 0).length,
      },
      aging: {
        current: Number(current.toFixed(2)),
        days1_30: Number(days1_30.toFixed(2)),
        days31_60: Number(days31_60.toFixed(2)),
        days61_90: Number(days61_90.toFixed(2)),
        days91_180: Number(days91_180.toFixed(2)),
        days180Plus: Number(days180Plus.toFixed(2)),
      },
      payables: supplier.payables.map((p) => ({
        id: p.id,
        billNumber: p.billNumber,
        billDate: p.billDate.toISOString().split("T")[0],
        dueDate: p.dueDate.toISOString().split("T")[0],
        creditTerms: p.creditTerms,
        billAmount: Number(p.billAmount),
        amountPaid: Number(p.amountPaid),
        amountOutstanding: Number(p.amountOutstanding),
        status: p.status,
      })),
      payments: supplier.supplierPayments.map((p) => ({
        id: p.id,
        paymentNumber: p.paymentNumber,
        paymentDate: p.paymentDate.toISOString().split("T")[0],
        paymentMethod: p.paymentMethod,
        amount: Number(p.amount),
        referenceNumber: p.referenceNumber || "—",
      })),
    });
  } catch (error: any) {
    console.error("GET /api/suppliers/:id/ledger error:", error);
    return NextResponse.json({ error: "Failed to fetch supplier ledger" }, { status: 500 });
  }
}
