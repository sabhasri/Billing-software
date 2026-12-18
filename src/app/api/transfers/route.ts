import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const transferItemSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  requestedQuantity: z.number().int().positive("Requested quantity must be greater than zero"),
  remarks: z.string().optional().nullable(),
});

const createTransferSchema = z.object({
  sourceWarehouseId: z.string().min(1, "Source warehouse is required"),
  destinationWarehouseId: z.string().min(1, "Destination warehouse is required"),
  priority: z.enum(["Low", "Normal", "High", "Urgent"]).default("Normal"),
  expectedTransferDate: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  items: z.array(transferItemSchema).min(1, "At least one product item is required"),
  submitForApproval: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const sourceWarehouse = searchParams.get("sourceWarehouse") || "All";
    const destinationWarehouse = searchParams.get("destinationWarehouse") || "All";
    const status = searchParams.get("status") || "All";
    const priority = searchParams.get("priority") || "All";
    const requestedBy = searchParams.get("requestedBy") || "All";
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = {
      sourceWarehouse: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { transferNo: { contains: search, mode: "insensitive" } },
        { remarks: { contains: search, mode: "insensitive" } },
        { items: { some: { product: { name: { contains: search, mode: "insensitive" } } } } },
        { items: { some: { product: { sku: { contains: search, mode: "insensitive" } } } } },
      ];
    }

    if (sourceWarehouse !== "All") {
      where.OR = [
        { sourceWarehouseId: sourceWarehouse },
        { sourceWarehouse: { name: { equals: sourceWarehouse, mode: "insensitive" } } },
      ];
    }

    if (destinationWarehouse !== "All") {
      where.OR = [
        { destinationWarehouseId: destinationWarehouse },
        { destinationWarehouse: { name: { equals: destinationWarehouse, mode: "insensitive" } } },
      ];
    }

    if (status !== "All") where.status = status;
    if (priority !== "All") where.priority = priority;

    if (requestedBy !== "All") {
      where.OR = [
        { requestedById: requestedBy },
        { requestedByName: { equals: requestedBy, mode: "insensitive" } },
      ];
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(new Date(endDate).setHours(23, 59, 59, 999));
    }

    let orderBy: any = { createdAt: sortOrder };
    if (sortBy === "transferNo") orderBy = { transferNo: sortOrder };
    if (sortBy === "priority") orderBy = { priority: sortOrder };
    if (sortBy === "status") orderBy = { status: sortOrder };

    const [transfers, totalCount] = await Promise.all([
      prisma.stockTransfer.findMany({
        where,
        include: {
          sourceWarehouse: { select: { id: true, name: true, code: true } },
          destinationWarehouse: { select: { id: true, name: true, code: true } },
          requestedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
          approvedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
          receivedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
          items: {
            include: {
              product: { select: { id: true, name: true, sku: true, unit: true, purchasePrice: true } },
            },
          },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.stockTransfer.count({ where }),
    ]);

    const mapped = transfers.map((t) => {
      let totalRequestedQty = 0;
      let totalShippedQty = 0;
      let totalReceivedQty = 0;
      let totalValue = 0;

      for (const item of t.items) {
        totalRequestedQty += item.requestedQuantity;
        totalShippedQty += item.shippedQuantity;
        totalReceivedQty += item.receivedQuantity;
        const pPrice = Number(item.product.purchasePrice) || 0;
        totalValue += item.requestedQuantity * pPrice;
      }

      return {
        id: t.id,
        transferNo: t.transferNo,
        sourceWarehouseId: t.sourceWarehouseId,
        sourceWarehouseName: t.sourceWarehouse.name,
        sourceWarehouseCode: t.sourceWarehouse.code,
        destinationWarehouseId: t.destinationWarehouseId,
        destinationWarehouseName: t.destinationWarehouse.name,
        destinationWarehouseCode: t.destinationWarehouse.code,
        requestedById: t.requestedById,
        requestedByName: t.requestedBy?.name || t.requestedByName || "Staff",
        requestedByRole: t.requestedBy?.role?.name || "Staff",
        approvedById: t.approvedById,
        approvedByName: t.approvedBy?.name || t.approvedByName || null,
        receivedById: t.receivedById,
        receivedByName: t.receivedBy?.name || t.receivedByName || null,
        status: t.status,
        priority: t.priority,
        remarks: t.remarks || "",
        expectedTransferDate: t.expectedTransferDate ? t.expectedTransferDate.toISOString().split("T")[0] : null,
        shippedAt: t.shippedAt ? t.shippedAt.toISOString() : null,
        receivedAt: t.receivedAt ? t.receivedAt.toISOString() : null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        totalItemsCount: t.items.length,
        totalRequestedQty,
        totalShippedQty,
        totalReceivedQty,
        totalValue: Number(totalValue.toFixed(2)),
        items: t.items.map((i) => ({
          id: i.id,
          productId: i.productId,
          productName: i.product.name,
          sku: i.product.sku,
          unit: i.product.unit,
          requestedQuantity: i.requestedQuantity,
          approvedQuantity: i.approvedQuantity,
          shippedQuantity: i.shippedQuantity,
          receivedQuantity: i.receivedQuantity,
          damagedQuantity: i.damagedQuantity,
          remarks: i.remarks || "",
        })),
      };
    });

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Viewed",
        description: `Viewed ${mapped.length} inter-warehouse stock transfer records`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    if (!searchParams.has("page") && !searchParams.has("limit")) {
      return NextResponse.json(mapped);
    }

    return NextResponse.json({
      transfers: mapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/transfers error:", error);
    return NextResponse.json({ error: "Failed to fetch stock transfers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = createTransferSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    // VALIDATION 1: Source & Destination Warehouses must not be equal
    if (data.sourceWarehouseId === data.destinationWarehouseId) {
      return NextResponse.json(
        { error: "Source Warehouse and Destination Warehouse cannot be the same location." },
        { status: 400 }
      );
    }

    // VALIDATION 2: Check Warehouses exist
    const [sourceWh, destWh] = await Promise.all([
      prisma.warehouse.findUnique({ where: { id: data.sourceWarehouseId } }),
      prisma.warehouse.findUnique({ where: { id: data.destinationWarehouseId } }),
    ]);

    if (!sourceWh) return NextResponse.json({ error: "Source Warehouse not found" }, { status: 404 });
    if (!destWh) return NextResponse.json({ error: "Destination Warehouse not found" }, { status: 404 });

    // VALIDATION 3: Check duplicate products inside the transfer
    const productIds = data.items.map((i) => i.productId);
    if (new Set(productIds).size !== productIds.length) {
      return NextResponse.json({ error: "Duplicate products detected in transfer item list." }, { status: 400 });
    }

    // VALIDATION 4: Verify stock availability at Source Warehouse
    const sourceInventories = await prisma.inventory.findMany({
      where: {
        warehouseId: data.sourceWarehouseId,
        productId: { in: productIds },
      },
    });

    const stockMap: Record<string, number> = {};
    for (const inv of sourceInventories) {
      stockMap[inv.productId] = inv.currentStock;
    }

    for (const item of data.items) {
      const avail = stockMap[item.productId] || 0;
      if (avail < item.requestedQuantity) {
        const prod = await prisma.product.findUnique({ where: { id: item.productId } });
        const name = prod ? prod.name : item.productId;
        return NextResponse.json(
          { error: `Insufficient stock at source warehouse "${sourceWh.name}" for "${name}". Available: ${avail}, Requested: ${item.requestedQuantity}` },
          { status: 400 }
        );
      }
    }

    const transferNo = `TRF-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;
    const initialStatus = data.submitForApproval ? "Pending Approval" : "Draft";

    const createdTransfer = await prisma.$transaction(async (tx) => {
      const transfer = await tx.stockTransfer.create({
        data: {
          transferNo,
          sourceWarehouseId: data.sourceWarehouseId,
          destinationWarehouseId: data.destinationWarehouseId,
          requestedById: user.id,
          requestedByName: user.name,
          priority: data.priority,
          expectedTransferDate: data.expectedTransferDate ? new Date(data.expectedTransferDate) : null,
          remarks: data.remarks || null,
          status: initialStatus,
          items: {
            create: data.items.map((i) => ({
              productId: i.productId,
              requestedQuantity: i.requestedQuantity,
              approvedQuantity: i.requestedQuantity,
              remarks: i.remarks || null,
            })),
          },
        },
        include: { items: true },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: data.submitForApproval ? "Transfer Submitted" : "Transfer Created",
        description: `Created stock transfer request #${transfer.transferNo} (${sourceWh.name} ➔ ${destWh.name}, ${data.items.length} items)`,
        referenceId: transfer.id,
        tx,
      });

      return transfer;
    });

    return NextResponse.json(createdTransfer, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/transfers error:", error);
    return NextResponse.json({ error: "Failed to create stock transfer: " + (error?.message || String(error)) }, { status: 500 });
  }
}
