import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { SalesTransactionEngine } from "@/lib/sales/SalesTransactionEngine";
import { isSaleTerminalStatus } from "@/lib/sales/saleStatus";
import { shownSku } from "@/lib/products/unsaved";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { id } = await params;
    const sale = await prisma.sale.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, name: true, phone: true, address: true, gstNumber: true } },
        items: {
          include: {
            product: {
              select: {
                name: true,
                sku: true,
                barcode: true,
                gstRate: true,
                unit: true,
              },
            },
            batch: { select: { batchNumber: true, expiryDate: true } },
          },
        },
        user: { select: { name: true } },
      },
    });

    if (!sale) {
      return NextResponse.json({ error: "Sale not found" }, { status: 404 });
    }

    const store = await prisma.store.findFirst();

    return NextResponse.json({
      id: sale.id,
      invoiceNumber: sale.invoiceNumber,
      date: sale.date,
      createdAt: sale.createdAt,
      customer: sale.customer
        ? {
            id: sale.customer.id,
            name: sale.customer.name,
            phone: sale.customer.phone || "",
            address: sale.customer.address || "",
            gstNumber: sale.customer.gstNumber || "",
          }
        : {
            id: null,
            name: sale.customerNameFallback || "Walk-in Customer",
            phone: sale.customerPhoneFallback || "",
            address: "",
            gstNumber: "",
          },
      paymentMode: sale.paymentMode,
      subtotal: Number(sale.subtotal),
      discountAmount: Number(sale.discountAmount),
      cgst: Number(sale.cgst),
      sgst: Number(sale.sgst),
      total: Number(sale.total),
      status: sale.status,
      cashierName: sale.user?.name || "Staff",
      storeName: store?.name || "BillMaster",
      storeAddress: store?.address || "",
      storePhone: store?.phone || "",
      storeGst: store?.gstNumber || "",
      items: sale.items.map((i) => ({
        id: i.id,
        productName: i.product.name,
        productSku: shownSku(i.product.sku),
        productBarcode: i.product.barcode || "",
        unit: i.product.unit,
        quantity: i.quantity,
        sellingPrice: Number(i.sellingPrice),
        discountPercent: Number(i.discountPercent),
        cgst: Number(i.cgst),
        sgst: Number(i.sgst),
        gstRate: Number(i.product.gstRate),
        total: Number(i.total),
        batchNumber: i.batch?.batchNumber || "",
        expiryDate: i.batch?.expiryDate
          ? new Date(i.batch.expiryDate).toISOString().substring(0, 10)
          : "",
      })),
    });
  } catch (error: any) {
    console.error("GET Sale [id] error:", error);
    return NextResponse.json({ error: "Failed to fetch sale" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const { id } = await params;
    const body = await req.json();
    const { status } = body;

    const existing = await prisma.sale.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Sale not found" }, { status: 404 });
    }

    const wasTerminal = isSaleTerminalStatus(existing.status);
    const willBeTerminal = isSaleTerminalStatus(status);

    // A sale that is already Void/Cancelled/Voided/Refunded/Returned has already had (or, if it
    // predates this fix, never had) its stock/GL/ledger effects reversed. Changing its status
    // again through this endpoint cannot be allowed to silently re-run or skip that reversal, so
    // it is blocked outright. See BUG-002 in docs/audit/BUG_AND_ERROR_REPORT.md.
    if (wasTerminal) {
      return NextResponse.json(
        {
          error: `Invoice ${existing.invoiceNumber} is already "${existing.status}" and cannot be changed through this endpoint. Issue a new sale or a sales return instead.`,
        },
        { status: 400 }
      );
    }

    let updated;

    if (willBeTerminal) {
      // Moving a live sale straight to a cancelling status must fully reverse what
      // SalesTransactionEngine.createSale posted (stock, GL vouchers, customer ledger/
      // receivable) rather than just flipping the status column. See BUG-002 in
      // docs/audit/BUG_AND_ERROR_REPORT.md.
      updated = await prisma.$transaction(async (tx) => {
        await SalesTransactionEngine.reverseSale(existing.id, user.id, tx);
        return tx.sale.update({
          where: { id },
          data: { status },
        });
      });
    } else {
      updated = await prisma.sale.update({
        where: { id },
        data: { status },
      });
    }

    if (status === "Refunded" || status === "Returned") {
      await createAuditLog({
        userId: user.id,
        module: "Sales",
        action: "Refund",
        description: `Refunded invoice ${existing.invoiceNumber} for total ${Number(existing.total).toFixed(2)}`,
        referenceId: existing.id,
      });
    } else if (status === "Void" || status === "Cancelled" || status === "Voided") {
      await createAuditLog({
        userId: user.id,
        module: "Sales",
        action: "Cancel Sale",
        description: `Cancelled invoice ${existing.invoiceNumber} for total ${Number(existing.total).toFixed(2)}`,
        referenceId: existing.id,
      });
    } else {
      await createAuditLog({
        userId: user.id,
        module: "Sales",
        action: "Sale Update",
        description: `Updated status of invoice ${existing.invoiceNumber} to ${status}`,
        referenceId: existing.id,
      });
    }

    return NextResponse.json({ message: "Sale updated successfully", sale: updated });
  } catch (error: any) {
    console.error("PUT Sale error:", error);
    return NextResponse.json({ error: error?.message || "Failed to update sale" }, { status: 500 });
  }
}
