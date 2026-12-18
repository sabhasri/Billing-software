import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const { id } = await params;
    const invoice = await prisma.purchaseInvoice.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true, gstNumber: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        items: {
          include: {
            goodsReceiptItem: { select: { id: true, batchId: true } },
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                unit: true,
                purchasePrice: true,
                gstRate: true,
              },
            },
          },
        },
      },
    });

    if (!invoice) {
      return NextResponse.json(
        { success: false, error: "Unable to load products from this purchase invoice." },
        { status: 404 }
      );
    }

    // Retrieve previous non-cancelled returns for this invoice
    const previousReturnItems = await prisma.purchaseReturnItem.findMany({
      where: {
        purchaseReturn: {
          purchaseInvoiceId: id,
          status: { not: "Cancelled" },
        },
      },
    });

    const activeBatches = await prisma.inventoryBatch.findMany({
      where: {
        warehouseId: invoice.warehouseId,
        productId: { in: invoice.items.map((i) => i.productId) },
        status: "Active",
      },
      orderBy: { createdAt: "desc" },
    });

    const items = invoice.items.map((item) => {
      const returnedQuantity = previousReturnItems
        .filter((ri) => ri.productId === item.productId)
        .reduce((sum, ri) => sum + Number(ri.quantityReturned), 0);

      const invoiceQuantity = Number(item.quantity);
      const returnableQuantity = Math.max(0, invoiceQuantity - returnedQuantity);
      const matchingBatch = activeBatches.find((b) => b.productId === item.productId);

      return {
        id: item.id,
        productId: item.productId,
        batchId: item.goodsReceiptItem?.batchId || matchingBatch?.id || null,
        productName: item.product.name,
        sku: item.product.sku,
        invoiceQuantity,
        returnedQuantity,
        returnableQuantity,
        unitPrice: Number(item.purchasePrice),
        taxRate: Number(item.taxPercent),
        discountPercent: Number(item.discountPercent || 0),
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        supplierId: invoice.supplierId,
        supplierName: invoice.supplier.name,
        warehouseId: invoice.warehouseId,
        warehouseName: invoice.warehouse.name,
        items,
      },
    });
  } catch (error: any) {
    console.error("Error fetching purchase invoice line items:", error);
    return NextResponse.json(
      { success: false, error: "Unable to load products from this purchase invoice." },
      { status: 500 }
    );
  }
}
