import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

const poItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive(),
  purchasePrice: z.number().positive(),
  gstRate: z.number().min(0).default(0),
  discountPercent: z.number().min(0).max(100).default(0),
});

const createPOSchema = z.object({
  supplierId: z.string().min(1),
  warehouseId: z.string().min(1),
  expectedDeliveryDate: z.string().optional().nullable(),
  currency: z.string().default("INR"),
  terms: z.string().optional().nullable(),
  discountAmount: z.number().min(0).default(0),
  cgst: z.number().min(0).default(0),
  sgst: z.number().min(0).default(0),
  shippingCharge: z.number().min(0).default(0),
  remarks: z.string().optional().nullable(),
  purchaseRequestId: z.string().optional().nullable(),
  items: z.array(poItemSchema).min(1),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [], total: 0 });

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "All";
    const search = searchParams.get("search") || "";
    const supplierId = searchParams.get("supplierId") || "";
    const warehouseId = searchParams.get("warehouseId") || "";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const skip = (page - 1) * limit;

    const whereConditions: any[] = [{ storeId: store.id }];

    if (status !== "All" && status !== "all") {
      whereConditions.push({ status: { equals: status, mode: "insensitive" } });
    }

    if (supplierId) {
      whereConditions.push({ supplierId });
    }

    if (warehouseId) {
      whereConditions.push({ warehouseId });
    }

    if (startDate || endDate) {
      const dateFilter: any = {};
      if (startDate) dateFilter.gte = new Date(startDate);
      if (endDate) dateFilter.lte = new Date(endDate);
      whereConditions.push({ orderDate: dateFilter });
    }

    if (search && search.trim() !== "") {
      const q = search.trim();
      whereConditions.push({
        OR: [
          { poNumber: { contains: q, mode: "insensitive" } },
          { supplier: { name: { contains: q, mode: "insensitive" } } },
          { warehouse: { name: { contains: q, mode: "insensitive" } } },
          { notes: { contains: q, mode: "insensitive" } },
        ],
      });
    }

    const where = { AND: whereConditions };

    const [pos, totalCount, allStorePOs] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          warehouse: { select: { id: true, name: true } },
          purchaseRequest: { select: { id: true, prNumber: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
          approvals: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 5 },
          grns: { select: { id: true, grnNumber: true, status: true } },
          _count: { select: { items: true, grns: true } },
        },
      }),
      prisma.purchaseOrder.count({ where }),
      prisma.purchaseOrder.findMany({
        where: { storeId: store.id },
        select: { status: true, total: true },
      }),
    ]);

    const summaryStats = {
      total: allStorePOs.length,
      pending: allStorePOs.filter(p => p.status === "Draft" || p.status === "Pending Approval").length,
      approved: allStorePOs.filter(p => p.status === "Approved").length,
      sent: allStorePOs.filter(p => p.status === "Sent").length,
      partiallyReceived: allStorePOs.filter(p => p.status === "Partially Received").length,
      completed: allStorePOs.filter(p => p.status === "Completed").length,
      cancelled: allStorePOs.filter(p => p.status === "Cancelled").length,
      totalValue: allStorePOs.reduce((sum, p) => sum + Number(p.total || 0), 0),
    };

    return NextResponse.json({
      success: true,
      data: pos,
      total: totalCount,
      page,
      limit,
      summaryStats,
    });
  } catch (error: any) {
    console.error("[GET /api/purchase-orders]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ success: false, error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    console.log("[POST /api/purchase-orders] Incoming Purchase Order Body:", body);
    console.log("[POST /api/purchase-orders] Supplier ID:", body.supplierId);
    console.log("[POST /api/purchase-orders] Warehouse ID:", body.warehouseId);
    console.log("[POST /api/purchase-orders] Items Count:", body.items?.length);

    const validation = createPOSchema.safeParse(body);
    if (!validation.success) {
      console.error("[POST /api/purchase-orders] Validation failed:", validation.error.flatten().fieldErrors);
      return NextResponse.json({ success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: false, error: "Store not found" }, { status: 404 });

    const po = await PurchaseEngine.createPurchaseOrder({
      storeId: store.id,
      userId: user.id,
      supplierId: validation.data.supplierId,
      warehouseId: validation.data.warehouseId,
      expectedDeliveryDate: validation.data.expectedDeliveryDate || undefined,
      currency: validation.data.currency,
      terms: validation.data.terms || undefined,
      discountAmount: validation.data.discountAmount,
      cgst: validation.data.cgst,
      sgst: validation.data.sgst,
      shippingCharge: validation.data.shippingCharge,
      remarks: validation.data.remarks || undefined,
      purchaseRequestId: validation.data.purchaseRequestId || undefined,
      items: validation.data.items,
    });

    console.log("[POST /api/purchase-orders] PO Created Successfully:", po.poNumber, po.id);

    return NextResponse.json({
      success: true,
      poId: po.id,
      poNumber: po.poNumber,
      status: po.status,
      data: po,
    }, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/purchase-orders Error]:", error);
    return NextResponse.json({
      success: false,
      error: error.message || "Failed to create purchase order",
      stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
    }, { status: 400 });
  }
}
