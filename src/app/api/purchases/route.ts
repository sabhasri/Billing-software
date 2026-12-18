import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { createAuditLog } from "@/lib/auditLogger";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

const poCreateSchema = z.object({
  supplierId: z.string(),
  warehouseId: z.string().optional(),
  warehouseName: z.string().optional(),
  orderDate: z.string().optional(),
  expectedDeliveryDate: z.string().optional().nullable(),
  items: z.array(
    z.object({
      productId: z.string(),
      quantity: z.number().int().positive(),
      purchasePrice: z.number().positive(),
      gstRate: z.number().nonnegative(),
    })
  ),
  status: z.enum(["Draft", "Pending Approval", "Approved", "Ordered", "Completed", "Cancelled"]).default("Draft"),
});

import { getCurrentUser } from "@/lib/currentUser";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store;
    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get("supplierId");
    const status = searchParams.get("status");

    const where: any = {
      supplier: {
        storeId: store.id,
      },
    };

    if (supplierId) where.supplierId = supplierId;
    if (status) where.status = status;

    const pos = await prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, unit: true } },
          },
        },
        approvals: {
          include: {
            user: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped = pos.map((p) => ({
      id: p.id,
      poNumber: p.poNumber,
      supplierId: p.supplierId,
      supplierName: p.supplier.name,
      warehouseId: p.warehouseId,
      warehouse: p.warehouse.name,
      orderDate: p.orderDate.toISOString().substring(0, 10),
      expectedDeliveryDate: p.expectedDeliveryDate ? p.expectedDeliveryDate.toISOString().substring(0, 10) : "N/A",
      subtotal: Number(p.subtotal),
      cgst: Number(p.cgst),
      sgst: Number(p.sgst),
      total: Number(p.total),
      status: p.status,
      items: p.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.product.name,
        sku: i.product.sku,
        unit: i.product.unit,
        quantity: i.quantity,
        receivedQuantity: i.receivedQuantity,
        purchasePrice: Number(i.purchasePrice),
        gstRate: Number(i.gstRate),
        total: Number(i.total),
      })),
      approvalHistory: p.approvals.map((a) => ({
        date: a.createdAt.toISOString().substring(0, 10),
        action: a.action,
        user: a.user.name,
        comments: a.comments || "",
      })),
      createdAt: p.createdAt,
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Purchases error:", error);
    return NextResponse.json({ error: "Failed to fetch purchase orders" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ success: false, error: "Unauthenticated" }, { status: 401 });
    const store = user.store;

    const body = await req.json();
    console.log("[POST /api/purchases] Incoming Purchase Order Body:", body);
    console.log("[POST /api/purchases] Supplier ID:", body.supplierId);
    console.log("[POST /api/purchases] Warehouse ID/Name:", body.warehouseId || body.warehouseName);
    console.log("[POST /api/purchases] Items Count:", body.items?.length);

    const validation = poCreateSchema.safeParse(body);
    if (!validation.success) {
      console.error("[POST /api/purchases] Validation failed:", validation.error.flatten().fieldErrors);
      return NextResponse.json(
        { success: false, error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { supplierId, warehouseId, warehouseName, orderDate, expectedDeliveryDate, items, status } = validation.data;

    // Resolve warehouse ID
    let resolvedWarehouseId = warehouseId;
    if (!resolvedWarehouseId && warehouseName) {
      const wh = await prisma.warehouse.findFirst({
        where: { storeId: store.id, name: warehouseName },
      });
      if (wh) {
        resolvedWarehouseId = wh.id;
      }
    }

    if (!resolvedWarehouseId) {
      const defaultWh = await prisma.warehouse.findFirst({
        where: { storeId: store.id, isDefault: true },
      });
      if (defaultWh) {
        resolvedWarehouseId = defaultWh.id;
      } else {
        const anyWh = await prisma.warehouse.findFirst({
          where: { storeId: store.id },
        });
        if (anyWh) {
          resolvedWarehouseId = anyWh.id;
        } else {
          return NextResponse.json({ success: false, error: "No warehouse configured in system." }, { status: 400 });
        }
      }
    }

    // Verify supplier exists
    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) {
      return NextResponse.json({ success: false, error: `Supplier with ID "${supplierId}" not found.` }, { status: 400 });
    }

    // Verify warehouse exists
    const warehouse = await prisma.warehouse.findUnique({ where: { id: resolvedWarehouseId } });
    if (!warehouse) {
      return NextResponse.json({ success: false, error: `Warehouse with ID "${resolvedWarehouseId}" not found.` }, { status: 400 });
    }

    // Delegate to PurchaseEngine for complete transactional execution and validation
    const po = await PurchaseEngine.createPurchaseOrder({
      storeId: store.id,
      userId: user.id,
      supplierId,
      warehouseId: resolvedWarehouseId,
      orderDate,
      expectedDeliveryDate: expectedDeliveryDate || undefined,
      status,
      items: items.map((i) => ({
        productId: i.productId,
        quantity: i.quantity,
        purchasePrice: i.purchasePrice,
        gstRate: i.gstRate,
      })),
    });

    console.log("[POST /api/purchases] Purchase Order Created Successfully:", po.poNumber, po.id);

    return NextResponse.json({
      success: true,
      poId: po.id,
      poNumber: po.poNumber,
      status: po.status,
      data: po,
    }, { status: 201 });
  } catch (error: any) {
    console.error("[POST /api/purchases Error]:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Failed to create purchase order",
        stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
      },
      { status: 400 }
    );
  }
}
