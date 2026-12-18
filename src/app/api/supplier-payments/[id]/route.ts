import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const payment = await prisma.supplierPayment.findUnique({
      where: { id },
      include: {
        supplier: true,
        bankAccount: true,
        user: { select: { id: true, name: true, email: true } },
        allocations: {
          include: {
            payable: true,
            purchaseInvoice: true,
          },
        },
      },
    });

    if (!payment) return NextResponse.json({ error: "Supplier Payment not found" }, { status: 404 });
    return NextResponse.json({ success: true, data: payment });
  } catch (error: any) {
    console.error("[GET /api/supplier-payments/[id]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const payment = await prisma.supplierPayment.findUnique({ where: { id } });
    if (!payment) return NextResponse.json({ error: "Payment not found" }, { status: 404 });

    if (payment.paymentStatus === "Posted") {
      return NextResponse.json({ error: "Cannot delete a posted payment. Use Cancel instead." }, { status: 400 });
    }

    await prisma.supplierPayment.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Draft payment deleted successfully." });
  } catch (error: any) {
    console.error("[DELETE /api/supplier-payments/[id]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
