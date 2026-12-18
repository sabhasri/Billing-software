import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { shownSku } from "@/lib/products/unsaved";
import { InvoiceDeliveryService } from "@/lib/services/invoiceDeliveryService";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json({ error: "Token missing." }, { status: 400 });
    }

    // Check delivery logs matching this token or calculate for sales
    const delivery = await prisma.invoiceDelivery.findFirst({
      where: {
        invoiceUrl: { contains: token },
      },
      include: {
        invoice: {
          include: {
            store: true,
            customer: { select: { id: true, name: true, phone: true, email: true, address: true } },
            items: {
              include: {
                product: { select: { name: true, sku: true, gstRate: true } },
              },
            },
          },
        },
      },
    });

    let sale: any =
      delivery?.invoice && InvoiceDeliveryService.verifySecureToken(delivery.invoice.id, token) ? delivery.invoice : null;

    if (!sale) {
      // Find matching sale by token check
      const sales = await prisma.sale.findMany({
        take: 50,
        orderBy: { createdAt: "desc" },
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

      sale = sales.find(s => InvoiceDeliveryService.verifySecureToken(s.id, token)) || null;
    }

    if (!sale) {
      return NextResponse.json({ error: "Invoice not found or unauthorized token." }, { status: 404 });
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
      items: sale.items.map((item: any) => ({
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
    console.error("GET /api/invoices/public/share error:", error);
    return NextResponse.json({ error: "Failed to load invoice" }, { status: 500 });
  }
}
