import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

const supplierUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().optional(),
  address: z.string().optional().nullable(),
  gstNumber: z.string().optional().nullable(),
  supplierType: z.enum(["Manufacturer", "Wholesaler", "Distributor", "Retailer"]).optional(),
  contactPerson: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { id } = await params;

    // Run safe reconciliation and backfill for this supplier first
    try {
      await SupplierLedgerEngine.reconcileSupplierLedger(id);
    } catch (reconcileErr) {
      console.error("Reconciliation error in GET supplier [id]:", reconcileErr);
    }

    const supplier = await prisma.supplier.findUnique({
      where: { id },
      include: {
        _count: { select: { purchaseOrders: true, purchaseInvoices: true, supplierPayments: true } },
        purchaseOrders: {
          orderBy: { createdAt: "desc" },
          include: {
            warehouse: { select: { name: true } },
            items: {
              include: { product: { select: { name: true, sku: true } } },
            },
          },
        },
        purchaseInvoices: {
          where: { status: { not: "Cancelled" } },
          orderBy: { invoiceDate: "desc" },
          include: {
            purchaseOrder: { select: { poNumber: true } },
            goodsReceipt: { select: { grnNumber: true } },
            warehouse: { select: { name: true } },
          },
        },
        supplierPayments: {
          where: { status: { not: "Cancelled" } },
          orderBy: { paymentDate: "desc" },
          include: {
            allocations: {
              include: { purchaseInvoice: { select: { invoiceNumber: true } } },
            },
          },
        },
        ledger: {
          orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    // Fetch generic Outward payments for backward compatibility if any
    const genericPayments = await prisma.payment.findMany({
      where: { supplierId: id, direction: "Outward" },
      orderBy: { createdAt: "desc" },
    });

    const totalPurchases = supplier.purchaseInvoices.reduce((sum, inv) => sum + Number(inv.grandTotal), 0);
    const totalSpPayments = supplier.supplierPayments.reduce((sum, sp) => sum + Number(sp.totalAmount || sp.amount), 0);
    const totalGenPayments = genericPayments.reduce((sum, gp) => sum + Number(gp.amount), 0);
    const totalPayments = totalSpPayments + (totalSpPayments > 0 ? 0 : totalGenPayments);

    const latestInvoiceDate = supplier.purchaseInvoices[0]?.invoiceDate;
    const latestPODate = supplier.purchaseOrders[0]?.orderDate;
    const lastPurchaseDate = latestInvoiceDate
      ? new Date(latestInvoiceDate).toISOString().split("T")[0]
      : latestPODate
      ? new Date(latestPODate).toISOString().split("T")[0]
      : supplier.joinedDate;

    // Combine supplier payments & generic payments for Payment History tab
    const combinedPaymentHistory = [
      ...supplier.supplierPayments.map((sp) => ({
        id: sp.id,
        paymentNumber: sp.paymentNumber || sp.referenceNumber || `SPAY-${sp.id.slice(-6)}`,
        date: new Date(sp.paymentDate).toISOString().split("T")[0],
        paymentDate: sp.paymentDate,
        method: sp.paymentMethod,
        reference: sp.paymentReference || sp.referenceNumber || "—",
        referenceNumber: sp.paymentReference || sp.referenceNumber || "—",
        amount: Number(sp.totalAmount || sp.amount),
        status: sp.paymentStatus || sp.status,
        invoices: sp.allocations.map((a) => a.purchaseInvoice?.invoiceNumber).filter(Boolean).join(", ") || "—",
      })),
      ...(supplier.supplierPayments.length === 0
        ? genericPayments.map((gp) => ({
            id: gp.id,
            paymentNumber: gp.referenceNo || `PAY-${gp.id.slice(-6)}`,
            date: new Date(gp.createdAt).toISOString().split("T")[0],
            paymentDate: gp.createdAt,
            method: gp.method,
            reference: gp.referenceNo || "—",
            referenceNumber: gp.referenceNo || "—",
            amount: Number(gp.amount),
            status: "Completed",
            invoices: "—",
          }))
        : []),
    ];

    const purchaseHistory = supplier.purchaseInvoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      supplierInvoiceNumber: inv.supplierInvoiceNumber,
      invoiceDate: new Date(inv.invoiceDate).toISOString().split("T")[0],
      dueDate: inv.dueDate ? new Date(inv.dueDate).toISOString().split("T")[0] : "—",
      poNumber: inv.purchaseOrder?.poNumber || "Direct",
      grnNumber: inv.goodsReceipt?.grnNumber || "Direct",
      warehouse: inv.warehouse?.name || "Main Store",
      grandTotal: Number(inv.grandTotal),
      amountPaid: Number(inv.amountPaid),
      outstandingAmount: Number(inv.outstandingAmount),
      status: inv.paymentStatus || inv.status,
    }));

    const ledger = supplier.ledger.map((l) => ({
      id: l.id,
      supplierId: l.supplierId,
      date: new Date(l.date || l.createdAt).toISOString().split("T")[0],
      transactionDate: l.transactionDate || l.date,
      referenceType: l.referenceType || l.transactionType,
      referenceNo: l.referenceNo || l.referenceNumber || "—",
      referenceNumber: l.referenceNumber || l.referenceNo || "—",
      description: l.description || "",
      debit: Number(l.debit),
      credit: Number(l.credit),
      balance: Number(l.runningBalance !== undefined ? l.runningBalance : l.balance),
      runningBalance: Number(l.runningBalance !== undefined ? l.runningBalance : l.balance),
    }));

    const openPOs = supplier.purchaseOrders
      .filter((po) => po.status !== "Completed" && po.status !== "Cancelled" && po.status !== "Rejected")
      .map((po) => ({
        id: po.id,
        poNumber: po.poNumber,
        orderDate: new Date(po.orderDate).toISOString().split("T")[0],
        warehouse: po.warehouse?.name || "Main Store",
        total: Number(po.total),
        status: po.status,
      }));

    return NextResponse.json({
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      address: supplier.address || "",
      gstNumber: supplier.gstNumber || "",
      supplierType: supplier.supplierType,
      contactPerson: supplier.contactPerson || "",
      email: supplier.email || "",
      outstandingPayable: Number(supplier.outstandingPayable),
      status: supplier.status,
      joinedDate: supplier.joinedDate,
      totalOrders: supplier._count.purchaseOrders,
      totalPurchases,
      totalPayments,
      lastPurchaseDate,
      purchaseHistory,
      paymentHistory: combinedPaymentHistory,
      ledger,
      openPOs,
    });
  } catch (error: any) {
    console.error("GET Supplier [id] error:", error);
    return NextResponse.json({ error: "Failed to fetch supplier details: " + error.message }, { status: 500 });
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
    const validation = supplierUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const updated = await prisma.supplier.update({
      where: { id },
      data: {
        ...(validation.data.name && { name: validation.data.name }),
        ...(validation.data.phone && { phone: validation.data.phone }),
        address: validation.data.address ?? existing.address,
        gstNumber: validation.data.gstNumber ?? existing.gstNumber,
        ...(validation.data.supplierType && { supplierType: validation.data.supplierType }),
        contactPerson: validation.data.contactPerson ?? existing.contactPerson,
        email: validation.data.email ?? existing.email,
        ...(validation.data.status && { status: validation.data.status }),
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Purchases",
      action: "Supplier Update",
      description: `Updated supplier details for ${updated.name} (Phone: ${updated.phone})`,
      referenceId: updated.id,
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      phone: updated.phone,
      address: updated.address || "",
      gstNumber: updated.gstNumber || "",
      supplierType: updated.supplierType,
      contactPerson: updated.contactPerson || "",
      email: updated.email || "",
      outstandingPayable: Number(updated.outstandingPayable),
      status: updated.status,
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT Supplier error:", error);
    return NextResponse.json({ error: "Failed to update supplier" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.supplier.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    const ordersCount = await prisma.purchaseOrder.count({ where: { supplierId: id } });
    if (ordersCount > 0) {
      await prisma.supplier.update({ where: { id }, data: { status: "Inactive" } });
      
      await createAuditLog({
        userId: user.id,
        module: "Purchases",
        action: "Supplier Deactivate",
        description: `Deactivated supplier "${existing.name}" due to existing purchase orders`,
        referenceId: existing.id,
      });

      return NextResponse.json({ message: "Supplier deactivated (has existing purchase orders)" });
    }

    await prisma.supplier.delete({ where: { id } });

    await createAuditLog({
      userId: user.id,
      module: "Purchases",
      action: "Supplier Delete",
      description: `Deleted supplier "${existing.name}"`,
      referenceId: existing.id,
    });

    return NextResponse.json({ message: "Supplier deleted successfully" });
  } catch (error: any) {
    console.error("DELETE Supplier error:", error);
    return NextResponse.json({ error: "Failed to delete supplier" }, { status: 500 });
  }
}
