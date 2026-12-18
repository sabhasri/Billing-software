import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { shownSku } from "@/lib/products/unsaved";
import { InvoiceDeliveryService } from "@/lib/services/invoiceDeliveryService";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ invoiceNumber: string }> }
) {
  try {
    const { invoiceNumber } = await params;
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    const sale = await prisma.sale.findUnique({
      where: { invoiceNumber },
      include: {
        store: true,
        customer: { select: { id: true, name: true, phone: true, email: true, address: true } },
        items: {
          include: {
            product: { select: { name: true, sku: true, gstRate: true } },
          },
        },
      },
    });

    if (!sale) {
      return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
    }

    // Token Validation to prevent IDOR / enumeration
    if (!token || !InvoiceDeliveryService.verifySecureToken(sale.id, token)) {
      return NextResponse.json(
        { error: "Unauthorized access. Invalid or expired invoice link." },
        { status: 401 }
      );
    }

    const payload = {
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      date: sale.createdAt.toISOString(),
      store: {
        name: sale.store.name,
        address: sale.store.address,
        phone: sale.store.phone,
        email: sale.store.email,
        gstNumber: sale.store.gstNumber,
        currency: sale.store.currency || "INR",
      },
      customer: sale.customer
        ? {
            name: sale.customer.name,
            phone: sale.customer.phone || "",
            email: sale.customer.email || "",
            address: sale.customer.address || "",
          }
        : {
            name: sale.customerNameFallback || "Walk-in Customer",
            phone: sale.customerPhoneFallback || "",
            email: sale.customerEmailFallback || "",
            address: "",
          },
      paymentMode: sale.paymentMode,
      status: sale.status,
      subtotal: Number(sale.subtotal),
      discountAmount: Number(sale.discountAmount),
      cgst: Number(sale.cgst),
      sgst: Number(sale.sgst),
      roundOff: Number((sale as any).roundOff ?? 0),
      grandTotal: Number(sale.total),
      items: sale.items.map((item) => ({
        id: item.id,
        productName: item.product.name,
        sku: shownSku(item.product.sku),
        quantity: item.quantity,
        sellingPrice: Number(item.sellingPrice),
        discountPercent: Number(item.discountPercent),
        total: Number(item.total),
        gstRate: Number(item.product.gstRate || 0),
      })),
    };

    return NextResponse.json(payload);
  } catch (error: any) {
    console.error("GET /api/invoices/public/[invoiceNumber] error:", error);
    return NextResponse.json({ error: "Failed to load invoice" }, { status: 500 });
  }
}
