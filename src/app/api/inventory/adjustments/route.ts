import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";
import { InventoryOptimizationEngine } from "@/lib/inventory/InventoryOptimizationEngine";

const adjustmentSchema = z.object({
  productId: z.string().min(1),
  warehouseId: z.string().min(1),
  adjustmentType: z.enum([
    "Increase",
    "Decrease",
    "Stock Count",
    "Damage",
    "Expiry",
    "Expired",
    "Lost",
    "Manual Correction",
  ]),
  quantity: z.number().positive().optional(),
  adjustmentQuantity: z.number().positive().optional(),
  batchId: z.string().optional().nullable(),
  reason: z.string().min(1, "Reason is required"),
  remarks: z.string().optional().nullable(),
  attachments: z.array(z.string()).optional(),
  submitForApproval: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const store = user.store || (await prisma.store.findFirst());
    if (!store) {
      return NextResponse.json({ error: "Store not found" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const warehouse = searchParams.get("warehouse") || "All";
    const adjustmentType = searchParams.get("adjustmentType") || "All";
    const status = searchParams.get("status") || "All";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";
    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.max(1, parseInt(searchParams.get("limit") || "25", 10));

    const where: any = {
      product: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { adjustmentNo: { contains: search, mode: "insensitive" } },
        { reason: { contains: search, mode: "insensitive" } },
        { product: { name: { contains: search, mode: "insensitive" } } },
        { product: { sku: { contains: search, mode: "insensitive" } } },
      ];
    }

    if (warehouse !== "All") {
      where.OR = [
        { warehouseId: warehouse },
        { warehouse: { name: { equals: warehouse, mode: "insensitive" } } },
      ];
    }

    if (adjustmentType !== "All") {
      where.adjustmentType = adjustmentType;
    }

    if (status !== "All") {
      where.status = status;
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) {
        where.createdAt.gte = new Date(startDate);
      }
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
    }

    let orderBy: any = { createdAt: sortOrder };
    if (sortBy === "adjustmentNo") {
      orderBy = { adjustmentNo: sortOrder };
    } else if (sortBy === "product") {
      orderBy = { product: { name: sortOrder } };
    } else if (sortBy === "quantity") {
      orderBy = { adjustmentQuantity: sortOrder };
    }

    const [total, records] = await Promise.all([
      prisma.inventoryAdjustment.count({ where }),
      prisma.inventoryAdjustment.findMany({
        where,
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              barcode: true,
              unit: true,
              purchasePrice: true,
            },
          },
          requestedBy: {
            select: {
              id: true,
              name: true,
              email: true,
              role: { select: { name: true } },
            },
          },
          approvedBy: {
            select: {
              id: true,
              name: true,
              email: true,
              role: { select: { name: true } },
            },
          },
        },
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const adjustments = records.map((adj) => ({
      id: adj.id,
      adjustmentNo: adj.adjustmentNo,
      warehouseId: adj.warehouseId,
      warehouseName: adj.warehouse?.name || "",
      warehouseCode: adj.warehouse?.code || "",
      productId: adj.productId,
      productName: adj.product?.name || "",
      sku: adj.product?.sku || "",
      barcode: adj.product?.barcode || "",
      unit: adj.product?.unit || "Piece",
      requestedById: adj.requestedById,
      requestedByName: adj.requestedBy?.name || adj.requestedByName || "Staff",
      requestedByRole: adj.requestedBy?.role?.name || "Staff",
      approvedById: adj.approvedById || undefined,
      approvedByName: adj.approvedBy?.name || adj.approvedByName || undefined,
      adjustmentType: adj.adjustmentType,
      reason: adj.reason,
      remarks: adj.remarks || "",
      oldQuantity: adj.oldQuantity,
      adjustmentQuantity: adj.adjustmentQuantity,
      newQuantity: adj.newQuantity,
      unitCost: Number(adj.unitCost),
      totalValue: Number(adj.totalValue),
      status: adj.status,
      attachments: adj.attachments || [],
      createdAt: adj.createdAt.toISOString(),
      updatedAt: adj.updatedAt.toISOString(),
      approvedAt: adj.approvedAt ? adj.approvedAt.toISOString() : undefined,
    }));

    return NextResponse.json({
      adjustments,
      total,
      page,
      limit,
    });
  } catch (error: any) {
    console.error("[GET /api/inventory/adjustments]:", error);
    return NextResponse.json(
      { error: "Failed to fetch inventory adjustments" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const body = await req.json();
    const validation = adjustmentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;
    const qty = data.quantity || data.adjustmentQuantity;
    if (!qty || qty <= 0) {
      return NextResponse.json({ success: false, error: "Quantity must be greater than zero" }, { status: 400 });
    }

    let adjType: any = data.adjustmentType;
    if (adjType === "Expiry") adjType = "Expired";

    if (data.submitForApproval) {
      const product = await prisma.product.findUnique({ where: { id: data.productId } });
      if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

      const warehouse = await prisma.warehouse.findUnique({ where: { id: data.warehouseId } });
      if (!warehouse) return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });

      const currentInv = await prisma.inventory.findFirst({
        where: { warehouseId: data.warehouseId, productId: data.productId },
      });
      const oldQuantity = currentInv?.currentStock || 0;

      let delta = qty;
      if (adjType === "Decrease" || adjType === "Damage" || adjType === "Expired" || adjType === "Lost") {
        delta = -qty;
      } else if (adjType === "Stock Count") {
        delta = qty - oldQuantity;
      }

      const newQuantity = Math.max(0, oldQuantity + delta);
      const unitCost = Number(product.purchasePrice || 0);
      const totalValue = Math.abs(delta) * unitCost;

      const adjustmentNo = `ADJ-${Date.now().toString().slice(-6)}`;
      const newAdj = await prisma.inventoryAdjustment.create({
        data: {
          adjustmentNo,
          warehouseId: data.warehouseId,
          productId: data.productId,
          requestedById: user.id,
          requestedByName: user.name,
          adjustmentType: adjType,
          reason: data.reason,
          remarks: data.remarks || null,
          oldQuantity,
          adjustmentQuantity: delta,
          newQuantity,
          unitCost,
          totalValue,
          status: "Pending Approval",
          attachments: data.attachments || [],
        },
      });

      return NextResponse.json({ success: true, adjustment: newAdj }, { status: 201 });
    }

    const result = await InventoryOptimizationEngine.adjustInventory({
      storeId: store.id,
      userId: user.id,
      productId: data.productId,
      warehouseId: data.warehouseId,
      adjustmentType: adjType,
      quantity: qty,
      batchId: data.batchId || undefined,
      reason: data.reason,
      remarks: data.remarks || undefined,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/inventory/adjustments]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
