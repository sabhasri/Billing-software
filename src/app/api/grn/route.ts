import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

const grnItemSchema = z.object({
  productId: z.string().min(1),
  orderedQty: z.number().min(0).default(0),
  receivedQty: z.number().optional(),
  intakeQty: z.number().optional(),
  acceptedQty: z.number().min(0).optional(),
  rejectedQty: z.number().min(0).default(0),
  damagedQty: z.number().min(0).default(0),
  purchasePrice: z.number().positive(),
  sellingPrice: z.number().min(0).optional(),
  batchNo: z.string().optional().nullable(),
  batchNumber: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  manufacturingDate: z.string().optional().nullable(),
  gstRate: z.number().min(0).default(0),
  remarks: z.string().optional().nullable(),
}).transform((i) => {
  const intake = i.intakeQty !== undefined ? Number(i.intakeQty) : (i.receivedQty !== undefined ? Number(i.receivedQty) : 0);
  const rec = i.receivedQty !== undefined && Number(i.receivedQty) > 0 ? Number(i.receivedQty) : intake;
  const batchCode = i.batchNumber || i.batchNo || undefined;
  return {
    ...i,
    receivedQty: rec,
    intakeQty: intake,
    batchNumber: batchCode,
    batchNo: batchCode,
  };
});

const createGRNSchema = z.object({
  supplierId: z.string().min(1),
  warehouseId: z.string().min(1),
  purchaseOrderId: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  invoiceDate: z.string().optional().nullable(),
  vehicleNumber: z.string().optional().nullable(),
  transporterName: z.string().optional().nullable(),
  freightCharges: z.number().min(0).default(0),
  otherCharges: z.number().min(0).default(0),
  remarks: z.string().optional().nullable(),
  items: z.array(grnItemSchema).min(1),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [], total: 0 });

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "All";
    const supplierId = searchParams.get("supplierId") || "";
    const warehouseId = searchParams.get("warehouseId") || "";
    const purchaseOrderId = searchParams.get("purchaseOrderId") || "";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";
    const search = searchParams.get("search") || "";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const skip = (page - 1) * limit;

    const whereConditions: any[] = [{ storeId: store.id }];

    if (status !== "All" && status !== "all") {
      whereConditions.push({ status: { equals: status, mode: "insensitive" } });
    }

    if (supplierId) whereConditions.push({ supplierId });
    if (warehouseId) whereConditions.push({ warehouseId });
    if (purchaseOrderId) whereConditions.push({ purchaseOrderId });

    if (startDate || endDate) {
      const dateFilter: any = {};
      if (startDate) dateFilter.gte = new Date(startDate);
      if (endDate) dateFilter.lte = new Date(endDate);
      whereConditions.push({ receiptDate: dateFilter });
    }

    if (search && search.trim() !== "") {
      const q = search.trim();
      whereConditions.push({
        OR: [
          { grnNumber: { contains: q, mode: "insensitive" } },
          { invoiceNumber: { contains: q, mode: "insensitive" } },
          { supplier: { name: { contains: q, mode: "insensitive" } } },
          { warehouse: { name: { contains: q, mode: "insensitive" } } },
        ],
      });
    }

    const where = { AND: whereConditions };

    const [grns, totalCount, allStoreGRNs] = await Promise.all([
      prisma.goodsReceiptNote.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          warehouse: { select: { id: true, name: true } },
          purchaseOrder: { select: { id: true, poNumber: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
          _count: { select: { items: true } },
        },
      }),
      prisma.goodsReceiptNote.count({ where }),
      prisma.goodsReceiptNote.findMany({
        where: { storeId: store.id },
        select: { status: true, totalAmount: true },
      }),
    ]);

    const summaryStats = {
      total: allStoreGRNs.length,
      pendingReceipts: allStoreGRNs.filter(g => g.status === "Draft").length,
      received: allStoreGRNs.filter(g => g.status === "Received" || g.status === "Completed").length,
      partiallyReceived: allStoreGRNs.filter(g => g.status === "Partially Received").length,
      cancelled: allStoreGRNs.filter(g => g.status === "Cancelled").length,
      totalValue: allStoreGRNs.reduce((sum, g) => sum + Number(g.totalAmount || 0), 0),
    };

    return NextResponse.json({
      success: true,
      data: grns,
      total: totalCount,
      page,
      limit,
      summaryStats,
    });
  } catch (error: any) {
    console.error("[GET /api/grn]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ success: false, error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    console.log("GRN Incoming Payload [POST /api/grn]:", JSON.stringify(body, null, 2));

    const validation = createGRNSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: false, error: "Store not found" }, { status: 404 });

    const grn = await PurchaseEngine.createGRN({
      storeId: store.id,
      userId: user.id,
      supplierId: validation.data.supplierId,
      warehouseId: validation.data.warehouseId,
      purchaseOrderId: validation.data.purchaseOrderId || undefined,
      invoiceNumber: validation.data.invoiceNumber || undefined,
      invoiceDate: validation.data.invoiceDate || undefined,
      vehicleNumber: validation.data.vehicleNumber || undefined,
      transporterName: validation.data.transporterName || undefined,
      freightCharges: validation.data.freightCharges,
      otherCharges: validation.data.otherCharges,
      remarks: validation.data.remarks || undefined,
      items: validation.data.items.map(i => ({
        ...i,
        acceptedQty: i.acceptedQty !== undefined ? i.acceptedQty : i.receivedQty,
        rejectedQty: i.rejectedQty || 0,
        damagedQty: i.damagedQty || 0,
        batchNumber: i.batchNumber || undefined,
        expiryDate: i.expiryDate || undefined,
        manufacturingDate: i.manufacturingDate || undefined,
        remarks: i.remarks || undefined,
      })),
    });

    return NextResponse.json({
      success: true,
      goodsReceiptId: grn.id,
      grnNumber: grn.grnNumber,
      inventoryUpdated: true,
      stockUpdated: true,
      data: grn,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST GRN Error [POST /api/grn]:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to process goods intake",
        stack: error?.stack,
      },
      { status: 500 }
    );
  }
}
