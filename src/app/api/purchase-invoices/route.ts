import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { z } from "zod";
import { PurchaseInvoiceEngine } from "@/lib/purchases/PurchaseInvoiceEngine";

const createInvoiceSchema = z.object({
  supplierInvoiceNumber: z.string().min(1, "Supplier Invoice Number is required"),
  goodsReceiptId: z.string().optional().nullable(),
  purchaseOrderId: z.string().optional().nullable(),
  supplierId: z.string().min(1, "Supplier is required"),
  warehouseId: z.string().min(1, "Warehouse is required"),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  paymentTerms: z.string().optional(),
  freightCharges: z.number().nonnegative().optional().default(0),
  otherCharges: z.number().nonnegative().optional().default(0),
  discountAmount: z.number().nonnegative().optional().default(0),
  notes: z.string().optional().nullable(),
  isInclusiveTax: z.boolean().optional().default(false),
  status: z.enum(["Draft", "Posted"]).optional().default("Draft"),
  items: z
    .array(
      z.object({
        goodsReceiptItemId: z.string().optional().nullable(),
        productId: z.string().min(1),
        quantity: z.number().positive(),
        purchasePrice: z.number().nonnegative(),
        discountPercent: z.number().nonnegative().optional().default(0),
        taxPercent: z.number().nonnegative().optional().default(0),
        remarks: z.string().optional().nullable(),
      })
    )
    .min(1, "At least one item is required"),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [] });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const supplierId = searchParams.get("supplierId") || "";
    const warehouseId = searchParams.get("warehouseId") || "";
    const status = searchParams.get("status") || "All";
    const paymentStatus = searchParams.get("paymentStatus") || "All";

    const where: any = { storeId: store.id };

    if (supplierId && supplierId !== "All") where.supplierId = supplierId;
    if (warehouseId && warehouseId !== "All") where.warehouseId = warehouseId;
    if (status !== "All") where.status = status;
    if (paymentStatus !== "All") where.paymentStatus = paymentStatus;

    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: "insensitive" } },
        { supplierInvoiceNumber: { contains: search, mode: "insensitive" } },
        { supplier: { name: { contains: search, mode: "insensitive" } } },
      ];
    }

    const invoices = await prisma.purchaseInvoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { id: true, name: true, gstNumber: true } },
        warehouse: { select: { id: true, name: true } },
        goodsReceipt: { select: { id: true, grnNumber: true } },
        purchaseOrder: { select: { id: true, poNumber: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    // Compute stats
    const totalAmount = invoices.reduce((s, i) => s + Number(i.grandTotal), 0);
    const outstandingAmount = invoices.reduce((s, i) => s + Number(i.outstandingAmount), 0);
    const overdueCount = invoices.filter(
      (i) => i.paymentStatus !== "Paid" && new Date(i.dueDate) < new Date()
    ).length;

    return NextResponse.json({
      success: true,
      data: invoices,
      summary: {
        totalInvoices: invoices.length,
        totalAmount: Number(totalAmount.toFixed(2)),
        outstandingAmount: Number(outstandingAmount.toFixed(2)),
        overdueCount,
      },
    });
  } catch (error: any) {
    console.error("[GET /api/purchase-invoices]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const body = await req.json();
    const validation = createInvoiceSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const invoice = await PurchaseInvoiceEngine.createInvoice({
      storeId: store.id,
      userId: user.id,
      supplierInvoiceNumber: validation.data.supplierInvoiceNumber,
      goodsReceiptId: validation.data.goodsReceiptId || undefined,
      purchaseOrderId: validation.data.purchaseOrderId || undefined,
      supplierId: validation.data.supplierId,
      warehouseId: validation.data.warehouseId,
      invoiceDate: validation.data.invoiceDate,
      dueDate: validation.data.dueDate,
      paymentTerms: validation.data.paymentTerms,
      freightCharges: validation.data.freightCharges,
      otherCharges: validation.data.otherCharges,
      discountAmount: validation.data.discountAmount,
      notes: validation.data.notes || undefined,
      isInclusiveTax: validation.data.isInclusiveTax,
      status: validation.data.status,
      items: validation.data.items.map((i) => ({
        ...i,
        goodsReceiptItemId: i.goodsReceiptItemId || undefined,
        remarks: i.remarks || undefined,
      })),
    });

    return NextResponse.json({ success: true, data: invoice }, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/purchase-invoices]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
