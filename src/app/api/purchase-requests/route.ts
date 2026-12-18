import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

const prItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().positive(),
  expectedCost: z.number().min(0).default(0),
  unit: z.string().optional().nullable(),
  taxPercent: z.number().min(0).default(0),
  requiredDate: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

const createPRSchema = z.object({
  warehouseId: z.string().min(1),
  supplierId: z.string().optional().nullable(),
  department: z.string().optional().nullable(),
  priority: z.enum(["Low", "Normal", "High", "Urgent"]).default("Normal"),
  remarks: z.string().optional().nullable(),
  items: z.array(prItemSchema).min(1),
});

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json([]);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "All";
    const priority = searchParams.get("priority") || "All";
    const warehouseId = searchParams.get("warehouseId") || "";
    const supplierId = searchParams.get("supplierId") || "";
    const search = searchParams.get("search") || "";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const skip = (page - 1) * limit;

    const whereConditions: any[] = [{ storeId: store.id }];

    if (status !== "All" && status !== "all") {
      whereConditions.push({ status: { equals: status, mode: "insensitive" } });
    }

    if (priority !== "All" && priority !== "all") {
      whereConditions.push({ priority: { equals: priority, mode: "insensitive" } });
    }

    if (warehouseId) {
      whereConditions.push({ warehouseId });
    }

    if (supplierId) {
      whereConditions.push({ supplierId });
    }

    if (search && search.trim() !== "") {
      const q = search.trim();
      whereConditions.push({
        OR: [
          { prNumber: { contains: q, mode: "insensitive" } },
          { department: { contains: q, mode: "insensitive" } },
          { remarks: { contains: q, mode: "insensitive" } },
          { supplier: { name: { contains: q, mode: "insensitive" } } },
          { warehouse: { name: { contains: q, mode: "insensitive" } } },
          { requestedBy: { name: { contains: q, mode: "insensitive" } } },
        ],
      });
    }

    const where = { AND: whereConditions };

    const [prs, totalCount, allStorePrs] = await Promise.all([
      prisma.purchaseRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          warehouse: { select: { id: true, name: true } },
          requestedBy: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true, sellingPrice: true, purchasePrice: true } } } },
          approvals: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 5 },
          _count: { select: { items: true } },
        },
      }),
      prisma.purchaseRequest.count({ where }),
      prisma.purchaseRequest.findMany({
        where: { storeId: store.id },
        select: { status: true, priority: true },
      }),
    ]);

    const summaryStats = {
      total: allStorePrs.length,
      pending: allStorePrs.filter(p => p.status === "Submitted" || p.status === "Pending Approval" || p.status === "Draft").length,
      approved: allStorePrs.filter(p => p.status === "Approved").length,
      rejected: allStorePrs.filter(p => p.status === "Rejected").length,
      cancelled: allStorePrs.filter(p => p.status === "Cancelled").length,
      urgent: allStorePrs.filter(p => p.priority === "Urgent").length,
    };

    return NextResponse.json({
      success: true,
      data: prs,
      total: totalCount,
      page,
      limit,
      summaryStats,
    });
  } catch (error: any) {
    console.error("[GET /api/purchase-requests]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = createPRSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const pr = await PurchaseEngine.createPurchaseRequest({
      storeId: store.id,
      userId: user.id,
      warehouseId: validation.data.warehouseId,
      supplierId: validation.data.supplierId || undefined,
      department: validation.data.department || undefined,
      priority: validation.data.priority,
      remarks: validation.data.remarks || undefined,
      items: validation.data.items.map(i => ({
        productId: i.productId,
        quantity: i.quantity,
        expectedCost: i.expectedCost,
        unit: i.unit ?? undefined,
        taxPercent: i.taxPercent,
        requiredDate: i.requiredDate ?? undefined,
        notes: i.notes ?? undefined,
      })),
    });

    return NextResponse.json({ success: true, data: pr }, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/purchase-requests]:", error);
    return NextResponse.json({ success: false, error: error.message, stack: process.env.NODE_ENV === "development" ? error.stack : undefined }, { status: 400 });
  }
}
