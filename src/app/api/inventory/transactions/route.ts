import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const warehouse = searchParams.get("warehouse") || "All";
    const product = searchParams.get("product") || "All";
    const movementType = searchParams.get("movementType") || "All";
    const referenceType = searchParams.get("referenceType") || "All";
    const status = searchParams.get("status") || "All";
    const createdBy = searchParams.get("createdBy") || "All";
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = {
      product: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { transactionNo: { contains: search, mode: "insensitive" } },
        { product: { name: { contains: search, mode: "insensitive" } } },
        { product: { sku: { contains: search, mode: "insensitive" } } },
        { product: { barcode: { contains: search, mode: "insensitive" } } },
        { remarks: { contains: search, mode: "insensitive" } },
        { notes: { contains: search, mode: "insensitive" } },
      ];
    }

    if (warehouse !== "All") {
      where.OR = [
        { warehouseId: warehouse },
        { warehouse: { name: { equals: warehouse, mode: "insensitive" } } },
        { sourceWarehouseId: warehouse },
        { destWarehouseId: warehouse },
      ];
    }

    if (product !== "All") {
      where.OR = [
        { productId: product },
        { product: { name: { equals: product, mode: "insensitive" } } },
      ];
    }

    if (movementType !== "All") {
      where.OR = [
        { movementType: movementType },
        { transactionType: movementType },
      ];
    }

    if (referenceType !== "All") {
      where.referenceType = referenceType;
    }

    if (status !== "All") {
      where.status = status;
    }

    if (createdBy !== "All") {
      where.user = { name: { equals: createdBy, mode: "insensitive" } };
    }

    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(new Date(endDate).setHours(23, 59, 59, 999));
    }

    let orderBy: any = { createdAt: sortOrder };
    if (sortBy === "quantity") orderBy = { quantity: sortOrder };
    if (sortBy === "product") orderBy = { product: { name: sortOrder } };
    if (sortBy === "warehouse") orderBy = { warehouse: { name: sortOrder } };

    const [transactions, totalCount] = await Promise.all([
      prisma.inventoryTransaction.findMany({
        where,
        include: {
          warehouse: { select: { id: true, name: true, code: true } },
          sourceWarehouse: { select: { id: true, name: true, code: true } },
          destWarehouse: { select: { id: true, name: true, code: true } },
          product: { select: { id: true, name: true, sku: true, barcode: true, unit: true, purchasePrice: true, sellingPrice: true } },
          user: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.inventoryTransaction.count({ where }),
    ]);

    const mapped = transactions.map((t) => {
      const transactionNo = t.transactionNo || `TXN-LEGACY-${t.id.substring(0, 6).toUpperCase()}`;
      const unitCost = Number(t.unitCost) || Number(t.product.purchasePrice) || 0;
      const totalValue = Number(t.totalValue) || Math.abs(t.quantity * unitCost);

      return {
        id: t.id,
        transactionNo,
        date: t.createdAt.toISOString(),
        productId: t.productId,
        productName: t.product.name,
        sku: t.product.sku,
        barcode: t.product.barcode || "",
        unit: t.product.unit,
        warehouseId: t.warehouseId,
        warehouseName: t.warehouse.name,
        sourceWarehouseName: t.sourceWarehouse?.name || "—",
        destWarehouseName: t.destWarehouse?.name || t.warehouse.name,
        movementType: t.movementType || t.transactionType,
        transactionType: t.transactionType,
        type: t.transactionType || t.movementType || "Movement",
        referenceType: t.referenceType || "Manual",
        referenceId: t.referenceId || null,
        previousStock: t.previousStock,
        quantity: t.quantity,
        newStock: t.newStock || t.previousStock + t.quantity,
        unitCost,
        totalValue,
        remarks: t.remarks || t.notes || "",
        status: t.status || "Completed",
        user: t.user.name,
        userRole: t.user.role?.name || "Staff",
        createdAt: t.createdAt.toISOString(),
      };
    });

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Movement Viewed",
        description: `Viewed ${mapped.length} stock movement audit records`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    if (!searchParams.has("page") && !searchParams.has("limit")) {
      return NextResponse.json(mapped);
    }

    return NextResponse.json({
      transactions: mapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/inventory/transactions error:", error);
    return NextResponse.json({ error: "Failed to fetch stock movements" }, { status: 500 });
  }
}
