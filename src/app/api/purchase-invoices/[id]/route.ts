import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const invoice = await prisma.purchaseInvoice.findUnique({
      where: { id },
      include: {
        supplier: true,
        warehouse: true,
        goodsReceipt: { include: { items: true } },
        purchaseOrder: { include: { items: true } },
        items: {
          include: {
            product: true,
            goodsReceiptItem: true,
          },
        },
      },
    });

    if (!invoice) {
      return NextResponse.json({ success: false, error: "Purchase Invoice not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: invoice });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();

    const existing = await prisma.purchaseInvoice.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    if (existing.status === "Posted") {
      return NextResponse.json({ error: "Cannot edit a posted invoice." }, { status: 400 });
    }

    const updated = await prisma.purchaseInvoice.update({
      where: { id },
      data: {
        supplierInvoiceNumber: body.supplierInvoiceNumber || existing.supplierInvoiceNumber,
        invoiceDate: body.invoiceDate ? new Date(body.invoiceDate) : existing.invoiceDate,
        dueDate: body.dueDate ? new Date(body.dueDate) : existing.dueDate,
        paymentTerms: body.paymentTerms || existing.paymentTerms,
        notes: body.notes || existing.notes,
        freightCharges: body.freightCharges !== undefined ? body.freightCharges : existing.freightCharges,
        otherCharges: body.otherCharges !== undefined ? body.otherCharges : existing.otherCharges,
      },
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const invoice = await prisma.purchaseInvoice.findUnique({ where: { id } });

    if (!invoice) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    if (invoice.status === "Posted") {
      return NextResponse.json({ error: "Cannot delete a posted invoice. Use cancel API instead." }, { status: 400 });
    }

    await prisma.purchaseInvoice.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Draft purchase invoice deleted." });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
