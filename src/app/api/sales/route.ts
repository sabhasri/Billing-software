import { NextRequest, NextResponse } from "next/server";
import { hasPermission, requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { SalesTransactionEngine } from "@/lib/sales/SalesTransactionEngine";
import { ReceiptDeliveryService } from "@/lib/delivery/ReceiptDeliveryService";
import { readMobile } from "@/lib/customerMobile";
import { findOrCreateByMobile, needsCustomerLink, type BillCustomer } from "@/lib/customers/byMobile";
import { createAuditLog } from "@/lib/audit";
import { shownSku } from "@/lib/products/unsaved";

const saleItemSchema = z.object({
  productId: z.string().min(1, "Product ID is required"),
  batchId: z.string().optional().nullable(),
  quantity: z.number().int().positive("Quantity must be a positive integer"),
  sellingPrice: z.number().positive("Selling price must be positive"),
  discountPercent: z.number().min(0).max(100).default(0),
  cgst: z.number().min(0).default(0),
  sgst: z.number().min(0).default(0),
  total: z.number().positive("Item total must be positive"),
  // An item from an unknown barcode that was not saved to Products.
  unsaved: z
    .object({
      name: z.string().trim().min(1, "Item name is required").max(120),
      barcode: z.string().max(200),
      gstRate: z.number().min(0).max(100),
    })
    .optional(),
});

const salePaymentLineSchema = z.object({
  mode: z.enum(["Cash", "UPI", "Card", "Bank"]),
  amount: z.number().positive("Each split payment line must be greater than zero"),
  referenceNo: z.string().max(100).optional().nullable(),
});

const saleCreateSchema = z.object({
  customerId: z.string().optional().nullable(),
  customerNameFallback: z.string().optional().nullable(),
  customerPhoneFallback: z.string().optional().nullable(),
  customerEmailFallback: z.string().optional().nullable(),
  // The warehouse chosen on the POS screen. Older queued offline sales may not send it.
  warehouseId: z.string().optional().nullable(),
  paymentMode: z.enum(["Cash", "UPI", "Card", "Credit", "Split"]).default("Cash"),
  // Only present for a sale paid across more than one mode (e.g. part Cash, part UPI). See
  // SalesTransactionEngine.createSale for why 2+ entries are required to actually trigger
  // split handling, and why these lines must sum to exactly `total`.
  payments: z.array(salePaymentLineSchema).max(10).optional(),
  subtotal: z.number().min(0),
  discountAmount: z.number().min(0).default(0),
  cgst: z.number().min(0).default(0),
  sgst: z.number().min(0).default(0),
  roundOff: z.number().default(0),
  total: z.number().min(0),
  idempotencyKey: z.string().min(1).max(100).optional(),
  items: z.array(saleItemSchema).min(1, "At least one sale item is required"),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const limit = parseInt(searchParams.get("limit") || "50", 10);

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json([]);

    const where: any = { storeId: store.id };
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: "insensitive" } },
        { customerNameFallback: { contains: search, mode: "insensitive" } },
        { customer: { name: { contains: search, mode: "insensitive" } } },
      ];
    }
    if (status !== "All") where.status = status;
    if (from || to) {
      where.createdAt = {};
      if (from) where.createdAt.gte = new Date(from);
      if (to) {
        const toDate = new Date(to);
        toDate.setHours(23, 59, 59, 999);
        where.createdAt.lte = toDate;
      }
    }

    const sales = await prisma.sale.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        payments: true,
        items: {
          include: {
            product: { select: { name: true, sku: true, gstRate: true, purchasePrice: true } },
          },
        },
      },
    });

    const mapped = sales.map((s) => ({
      id: s.id,
      invoiceNumber: s.invoiceNumber,
      date: s.createdAt,
      customer: s.customer
        ? { id: s.customer.id, name: s.customer.name, phone: s.customer.phone || "" }
        : { id: null, name: s.customerNameFallback || "Walk-in Customer", phone: s.customerPhoneFallback || "" },
      paymentMode: s.paymentMode,
      payments: (s as any).payments?.length
        ? (s as any).payments.map((p: any) => ({ mode: p.mode, amount: Number(p.amount), referenceNo: p.referenceNo }))
        : undefined,
      subtotal: Number(s.subtotal),
      discountAmount: Number(s.discountAmount),
      cgst: Number(s.cgst),
      sgst: Number(s.sgst),
      roundOff: Number((s as any).roundOff ?? 0),
      total: Number(s.total),
      status: s.status,
      items: s.items.map((i) => ({
        id: i.id,
        productName: i.product.name,
        productSku: shownSku(i.product.sku),
        quantity: i.quantity,
        sellingPrice: Number(i.sellingPrice),
        discountPercent: Number(i.discountPercent),
        cgst: Number(i.cgst),
        sgst: Number(i.sgst),
        total: Number(i.total),
        gstRate: Number(i.product.gstRate),
        product: {
          purchasePrice: Number(i.product.purchasePrice),
        },
      })),
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("[GET /api/sales error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch sales records",
        details: error.message,
        stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  console.log("[SALE START] Delegating POST /api/sales transaction to SalesTransactionEngine...");

  try {
    const body = await req.json();
    const validation = saleCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = validation.data;

    let store = await prisma.store.findFirst();
    if (!store) {
      store = await prisma.store.create({
        data: {
          name: "BillMaster Enterprise POS",
          address: "Sector 5, Rohini, Delhi",
          phone: "+91 98765 43210",
          email: "billing@billmaster.com",
        },
      });
    }

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthenticated" }, { status: 401 });
    }

    let warehouse = data.warehouseId
      ? await prisma.warehouse.findFirst({
          where: { id: data.warehouseId, storeId: store.id, status: "Active", allowSales: true },
        })
      : null;
    // Never fall back to another warehouse when a specific one was asked for.
    if (data.warehouseId && !warehouse) {
      return NextResponse.json(
        { success: false, error: "The selected warehouse cannot be used for sales. Choose another warehouse." },
        { status: 400 }
      );
    }
    if (!warehouse) {
      warehouse = await prisma.warehouse.findFirst({
        where: { storeId: store.id, isDefault: true },
      });
    }
    if (!warehouse) {
      warehouse = await prisma.warehouse.findFirst({ where: { storeId: store.id } });
    }
    if (!warehouse) {
      warehouse = await prisma.warehouse.create({
        data: { storeId: store.id, name: "Main Store", isDefault: true },
      });
    }

    const saleParams = {
      storeId: store.id,
      userId: user.id,
      warehouseId: warehouse.id,
      customerId: data.customerId || null,
      customerNameFallback: data.customerNameFallback || null,
      customerPhoneFallback: data.customerPhoneFallback || null,
      customerEmailFallback: data.customerEmailFallback || null,
      paymentMode: data.paymentMode,
      payments: data.payments,
      subtotal: data.subtotal,
      discountAmount: data.discountAmount,
      cgst: data.cgst,
      sgst: data.sgst,
      roundOff: data.roundOff,
      total: data.total,
      idempotencyKey: data.idempotencyKey,
      items: data.items,
    };

    // A bill with a mobile number but no chosen customer: link the saved customer with that
    // number, or save a new one together with the sale. If the sale fails, neither is saved.
    // Credit sales still need a customer chosen on screen first.
    const mobile = readMobile(data.customerPhoneFallback);
    const typedName = (data.customerNameFallback || "").trim();
    const newName = typedName && typedName !== "Walk-in Customer" ? typedName : null;
    let billCustomer: BillCustomer | null = null;

    const linkByMobile =
      !data.customerId &&
      data.paymentMode !== "Credit" &&
      mobile.status === "valid" &&
      (await needsCustomerLink(store.id, mobile.digits, !!newName && (await hasPermission("customers.create"))));
    const canCreate = linkByMobile && (await hasPermission("customers.create"));

    const result = linkByMobile
      ? await prisma.$transaction(
          async tx => {
            billCustomer = await findOrCreateByMobile(tx, {
              storeId: saleParams.storeId,
              digits: mobile.digits,
              name: canCreate ? newName : null,
            });
            return SalesTransactionEngine.createSale({
              ...saleParams,
              ...(billCustomer && {
                customerId: billCustomer.id,
                // Kept on the sale too, so lists that show the bill's own name still do.
                customerNameFallback: billCustomer.name,
                customerPhoneFallback: mobile.digits,
              }),
              tx,
            });
          },
          { maxWait: 10000, timeout: 20000 }
        )
      : await SalesTransactionEngine.createSale(saleParams);

    const saved = billCustomer as BillCustomer | null;
    if (saved?.isNew) {
      await createAuditLog({
        userId: user.id,
        module: "Customers",
        action: "Customer Create",
        description: `Created customer "${saved.name}" during POS sale ${result.sale.invoiceNumber}`,
        referenceId: saved.id,
      });
    }

    // Trigger Digital Receipt Delivery asynchronously in background
    ReceiptDeliveryService.triggerAsyncDelivery(result.sale.id);

    return NextResponse.json(
      {
        success: true,
        sale: result.sale,
        id: result.sale.id,
        invoiceNumber: result.sale.invoiceNumber,
        total: result.sale.total,
        roundOff: Number((result.sale as any).roundOff ?? data.roundOff ?? 0),
        paymentMode: result.sale.paymentMode,
        payments: result.sale.payments,
        status: result.sale.status,
        date: result.sale.date,
        customer: saved,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("[POST /api/sales TRANSACTION ERROR]:", error);

    if (error.missingAccounts) {
      return NextResponse.json(
        {
          success: false,
          error: error.error || "Chart of Accounts validation failed",
          missingAccounts: error.missingAccounts,
          suggestion: error.suggestion || "Run ensureDefaultAccounts() or Accounting Repair.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to create sale",
        details: error.details || error.message,
        stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
      },
      { status: 400 }
    );
  }
}
