import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const customerUpdateSchema = z.object({
  customerCode: z.string().optional().nullable(),
  groupId: z.string().optional().nullable(),
  name: z.string().min(1).optional(),
  phone: z.string().optional().nullable(),
  altPhone: z.string().optional().nullable(),
  email: z.string().email("Invalid email format").or(z.string().length(0)).optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  gstNumber: z.string().optional().nullable(),
  customerType: z.string().optional(),
  creditLimit: z.number().min(0, "Credit limit cannot be negative").optional(),
  status: z.enum(["Active", "Inactive"]).optional(),
  notes: z.string().optional().nullable(),
  preferredInvoiceDelivery: z.enum(["WHATSAPP", "SMS", "EMAIL", "ASK_EVERY_TIME"]).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { id } = await params;
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        group: { select: { id: true, name: true } },
        _count: { select: { sales: true } },
        sales: {
          orderBy: { createdAt: "desc" },
          include: {
            user: { select: { id: true, name: true } },
            returns: {
              include: {
                items: { include: { product: { select: { id: true, name: true, sku: true } } } }
              }
            },
            items: {
              include: {
                product: { select: { id: true, name: true, sku: true, gstRate: true } },
              },
            },
          },
        },
        salesReturns: {
          orderBy: { createdAt: "desc" },
          include: {
            sale: { select: { id: true, invoiceNumber: true } },
            items: {
              include: {
                product: { select: { id: true, name: true, sku: true } }
              }
            }
          }
        },
        payments: {
          orderBy: { date: "desc" },
          include: {
            user: { select: { id: true, name: true } },
          },
        },
        ledger: { orderBy: { date: "asc" } },
        followups: {
          orderBy: { followupDate: "asc" },
          include: { createdBy: { select: { id: true, name: true } } },
        },
        communications: {
          orderBy: { createdAt: "desc" },
          include: { createdBy: { select: { id: true, name: true } } },
        },
      },
    });

    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    // ── Ledger Reconciliation / Backfill Check ──────────────────────────────
    const existingLedger = customer.ledger;
    const creditSales = customer.sales.filter((s) => s.paymentMode === "Credit" && s.status === "Completed");
    const customerPayments = customer.payments;

    let missingCreated = false;
    for (const sale of creditSales) {
      const exists = existingLedger.some(
        (l) => l.referenceNo === sale.invoiceNumber || (l.description && l.description.includes(sale.invoiceNumber))
      );
      if (!exists) {
        await prisma.customerLedger.create({
          data: {
            customerId: id,
            date: sale.createdAt,
            referenceType: "Sales Invoice",
            referenceNo: sale.invoiceNumber,
            description: `Credit sale - ${sale.invoiceNumber}`,
            debit: sale.total,
            credit: 0,
            balance: 0,
          },
        });
        missingCreated = true;
      }
    }

    for (const pay of customerPayments) {
      const refNo = pay.referenceNo || `PAY-${pay.id.slice(0, 6).toUpperCase()}`;
      const exists = existingLedger.some(
        (l) => l.referenceNo === refNo || (l.description && l.description.includes(refNo))
      );
      if (!exists) {
        await prisma.customerLedger.create({
          data: {
            customerId: id,
            date: pay.date,
            referenceType: "Customer Payment",
            referenceNo: refNo,
            description: pay.notes || `Payment received - ${pay.method}`,
            debit: 0,
            credit: pay.amount,
            balance: 0,
          },
        });
        missingCreated = true;
      }
    }

    let finalLedger = existingLedger;
    if (missingCreated) {
      finalLedger = await prisma.customerLedger.findMany({
        where: { customerId: id },
        orderBy: { date: "asc" },
      });
    }

    // Recalculate running balance chronologically
    let runningBal = 0;
    const mappedLedger = [];
    for (const entry of finalLedger) {
      runningBal += Number(entry.debit) - Number(entry.credit);
      if (Number(entry.balance) !== runningBal) {
        await prisma.customerLedger.update({
          where: { id: entry.id },
          data: { balance: runningBal },
        });
      }
      mappedLedger.push({
        id: entry.id,
        date: entry.date,
        referenceType: entry.referenceType || "Transaction",
        referenceNo: entry.referenceNo || "",
        description: entry.description || "",
        debit: Number(entry.debit),
        credit: Number(entry.credit),
        balance: Number(runningBal),
      });
    }

    // Financial Metrics Calculation
    const completedSales = customer.sales.filter((s) => s.status === "Completed");
    const totalSalesAmount = completedSales.reduce((acc, s) => acc + Number(s.total), 0);
    const totalPaidAmount = customer.payments.reduce((acc, p) => acc + Number(p.amount), 0);
    const lastSaleDate = customer.sales.length > 0 ? customer.sales[0].createdAt : null;

    return NextResponse.json({
      id: customer.id,
      storeId: customer.storeId,
      groupId: customer.groupId,
      group: customer.group ? { id: customer.group.id, name: customer.group.name } : null,
      customerCode: customer.customerCode || `CUST-${customer.id.slice(0, 5).toUpperCase()}`,
      name: customer.name,
      phone: customer.phone || "",
      altPhone: customer.altPhone || "",
      email: customer.email || "",
      address: customer.address || "",
      city: customer.city || "",
      state: customer.state || "",
      pincode: customer.pincode || "",
      gstNumber: customer.gstNumber || "",
      customerType: customer.customerType,
      creditLimit: Number(customer.creditLimit),
      outstandingCredit: Number(customer.outstandingCredit),
      status: customer.status,
      notes: customer.notes || "",
      joinedDate: customer.joinedDate,
      
      // Financial Summary Metrics (Step 23.5)
      metrics: {
        totalSales: Number(totalSalesAmount.toFixed(2)),
        totalOrders: customer.sales.length,
        totalPaid: Number(totalPaidAmount.toFixed(2)),
        outstandingCredit: Number(customer.outstandingCredit),
        lastSaleDate,
      },

      sales: customer.sales.map((s) => ({
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        subtotal: Number(s.subtotal),
        discountAmount: Number(s.discountAmount),
        cgst: Number(s.cgst),
        sgst: Number(s.sgst),
        total: Number(s.total),
        paymentMode: s.paymentMode,
        status: s.status,
        date: s.createdAt,
        cashierName: s.user?.name || "Cashier",
        items: s.items.map((i) => ({
          id: i.id,
          productId: i.productId,
          productName: i.product.name,
          sku: i.product.sku,
          gstRate: Number(i.product.gstRate),
          quantity: i.quantity,
          sellingPrice: Number(i.sellingPrice),
          discountPercent: Number(i.discountPercent),
          cgst: Number(i.cgst),
          sgst: Number(i.sgst),
          total: Number(i.total),
        })),
      })),

      payments: customer.payments.map((p) => ({
        id: p.id,
        paymentNumber: p.referenceNo || `PAY-${p.id.slice(0, 6).toUpperCase()}`,
        date: p.date,
        method: p.method,
        amount: Number(p.amount),
        referenceNo: p.referenceNo || "—",
        notes: p.notes || "",
        cashierName: p.user?.name || "System",
        status: "Completed",
      })),

      ledger: mappedLedger,
      followups: (customer.followups || []).map((f) => ({
        id: f.id,
        title: f.title,
        description: f.description || "",
        type: f.type,
        followupDate: f.followupDate,
        status: f.status,
        outcome: f.outcome || "",
        completedAt: f.completedAt,
        createdByName: f.createdBy?.name || "System",
        createdAt: f.createdAt,
      })),
      communications: (customer.communications || []).map((c) => ({
        id: c.id,
        channel: c.channel,
        subject: c.subject || "",
        message: c.message,
        status: c.status,
        metadata: c.metadata || "",
        createdByName: c.createdBy?.name || "System",
        createdAt: c.createdAt,
      })),
      createdAt: customer.createdAt,
      updatedAt: customer.updatedAt,
    });
  } catch (error: any) {
    console.error("GET Customer [id] error:", error);
    return NextResponse.json({ error: "Failed to fetch customer details" }, { status: 500 });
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
    const validation = customerUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const existing = await prisma.customer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const d = validation.data;

    // Check duplicate phone if changed
    if (d.phone && d.phone.trim() !== "" && d.phone.trim() !== existing.phone) {
      const dup = await prisma.customer.findFirst({
        where: { storeId: existing.storeId, phone: d.phone.trim(), id: { not: id } },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Customer with phone '${d.phone.trim()}' already exists.` },
          { status: 400 }
        );
      }
    }

    // Check duplicate email if changed
    if (d.email && d.email.trim() !== "" && d.email.trim() !== existing.email) {
      const dup = await prisma.customer.findFirst({
        where: { storeId: existing.storeId, email: d.email.trim(), id: { not: id } },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Customer with email '${d.email.trim()}' already exists.` },
          { status: 400 }
        );
      }
    }

    // Check duplicate customerCode if changed
    if (d.customerCode && d.customerCode.trim() !== "" && d.customerCode.trim() !== existing.customerCode) {
      const dup = await prisma.customer.findFirst({
        where: { storeId: existing.storeId, customerCode: d.customerCode.trim(), id: { not: id } },
      });
      if (dup) {
        return NextResponse.json(
          { error: `Customer with code '${d.customerCode.trim()}' already exists.` },
          { status: 400 }
        );
      }
    }

    let finalGroupId: string | null | undefined = undefined;
    if (d.groupId !== undefined) {
      if (d.groupId && d.groupId.trim() !== "") {
        const g = await prisma.customerGroup.findFirst({
          where: { id: d.groupId, storeId: existing.storeId },
        });
        if (!g) {
          return NextResponse.json(
            { error: "Invalid customer group ID or group belongs to another store" },
            { status: 400 }
          );
        }
        finalGroupId = g.id;
      } else {
        finalGroupId = null;
      }
    }

    const updated = await prisma.customer.update({
      where: { id },
      data: {
        ...(d.customerCode !== undefined && { customerCode: d.customerCode }),
        ...(finalGroupId !== undefined && { groupId: finalGroupId }),
        ...(d.name && { name: d.name }),
        ...(d.phone !== undefined && { phone: d.phone }),
        ...(d.altPhone !== undefined && { altPhone: d.altPhone }),
        ...(d.email !== undefined && { email: d.email }),
        ...(d.address !== undefined && { address: d.address }),
        ...(d.city !== undefined && { city: d.city }),
        ...(d.state !== undefined && { state: d.state }),
        ...(d.pincode !== undefined && { pincode: d.pincode }),
        ...(d.gstNumber !== undefined && { gstNumber: d.gstNumber }),
        ...(d.customerType && { customerType: d.customerType }),
        ...(d.creditLimit !== undefined && { creditLimit: d.creditLimit }),
        ...(d.status && { status: d.status }),
        ...(d.notes !== undefined && { notes: d.notes }),
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Customer",
      action: "Customer Updated",
      description: `Updated customer record for "${updated.name}" (${updated.id})`,
      referenceId: updated.id,
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PUT Customer [id] error:", error);
    return NextResponse.json({ error: "Failed to update customer" }, { status: 500 });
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
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            sales: true,
            payments: true,
            ledger: true,
            receivables: true,
          },
        },
      },
    });

    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const { sales, payments, ledger, receivables } = customer._count;
    if (sales > 0 || payments > 0 || ledger > 0 || receivables > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete customer '${customer.name}' because they have associated transactions (${sales} sales, ${payments} payments, ${ledger} ledger entries). Please deactivate the customer instead.`,
        },
        { status: 400 }
      );
    }

    await prisma.customer.delete({ where: { id } });

    await createAuditLog({
      userId: user.id,
      module: "Customer",
      action: "Customer Deleted",
      description: `Deleted customer record "${customer.name}" (${customer.id})`,
      referenceId: customer.id,
    });

    return NextResponse.json({ message: `Customer '${customer.name}' deleted successfully.` });
  } catch (error: any) {
    console.error("DELETE Customer [id] error:", error);
    return NextResponse.json({ error: "Failed to delete customer" }, { status: 500 });
  }
}
