import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

const siItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive(),
  purchasePrice: z.number().positive(),
  gstRate: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
});

const createSISchema = z.object({
  supplierId: z.string().min(1),
  purchaseOrderId: z.string().optional().nullable(),
  grnId: z.string().optional().nullable(),
  dueDate: z.string().optional().nullable(),
  discountAmount: z.number().min(0).default(0),
  cgst: z.number().min(0).default(0),
  sgst: z.number().min(0).default(0),
  remarks: z.string().optional().nullable(),
  items: z.array(siItemSchema).min(1),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json([]);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "All";
    const supplierId = searchParams.get("supplierId") || "";
    const search = searchParams.get("search") || "";
    const limit = parseInt(searchParams.get("limit") || "50");

    const where: any = { storeId: store.id };
    if (status !== "All") where.status = status;
    if (supplierId) where.supplierId = supplierId;
    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: "insensitive" } },
        { supplier: { name: { contains: search, mode: "insensitive" } } },
      ];
    }

    const invoices = await prisma.supplierInvoice.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { name: true, sku: true } } } },
        _count: { select: { items: true } },
      },
    });

    return NextResponse.json({ success: true, data: invoices, total: invoices.length });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = createSISchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const si = await PurchaseEngine.createSupplierInvoice({
      storeId: store.id,
      userId: user.id,
      supplierId: validation.data.supplierId,
      purchaseOrderId: validation.data.purchaseOrderId || undefined,
      grnId: validation.data.grnId || undefined,
      dueDate: validation.data.dueDate || undefined,
      discountAmount: validation.data.discountAmount,
      cgst: validation.data.cgst,
      sgst: validation.data.sgst,
      remarks: validation.data.remarks || undefined,
      items: validation.data.items,
    });

    return NextResponse.json({ success: true, data: si }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message, stack: process.env.NODE_ENV === "development" ? error.stack : undefined }, { status: 400 });
  }
}
