import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { EXCEPT_UNSAVED } from "@/lib/products/unsaved";

export async function GET(req: NextRequest) {
  try {
    // 1. RBAC Guard: Verify Inventory View Permission
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    // 2. Fetch authenticated user details
    const currentUser = await getCurrentUser();
    const store = currentUser?.store || (await prisma.store.findFirst());
    if (!store) {
      return NextResponse.json({ error: "Store not configured" }, { status: 404 });
    }

    // 3. Record Audit Log: "Inventory Dashboard Viewed"
    if (currentUser) {
      const ipAddress =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "127.0.0.1";

      createAuditLog({
        userId: currentUser.id,
        module: "Inventory",
        action: "Inventory Dashboard Viewed",
        description: `User ${currentUser.name} (${currentUser.email}) viewed the Inventory Dashboard from ${ipAddress}`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    // 4. Parallel database queries via Promise.all
    const [
      totalProducts,
      activeProducts,
      totalCategories,
      totalWarehouses,
      rawProducts,
      rawInventory,
      last10Movements,
      last10Adjustments,
      last10Transfers,
    ] = await Promise.all([
      // Total Products count
      prisma.product.count({ where: { storeId: store.id, ...EXCEPT_UNSAVED } }),
      // Active Products count
      prisma.product.count({ where: { storeId: store.id, status: "Active" } }),
      // Total Categories count
      prisma.category.count({ where: { storeId: store.id } }),
      // Total Warehouses count
      prisma.warehouse.count({ where: { storeId: store.id } }),
      // Products with purchasePrice & minStock
      prisma.product.findMany({
        where: { storeId: store.id, ...EXCEPT_UNSAVED },
        select: {
          id: true,
          name: true,
          sku: true,
          purchasePrice: true,
          sellingPrice: true,
          minStock: true,
          status: true,
        },
      }),
      // Sum of stocks grouped by productId
      prisma.inventory.groupBy({
        by: ["productId"],
        _sum: { currentStock: true },
      }),
      // Last 10 Stock Movements
      prisma.inventoryTransaction.findMany({
        take: 10,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, name: true, email: true } },
          product: { select: { id: true, name: true, sku: true } },
          warehouse: { select: { id: true, name: true } },
          sourceWarehouse: { select: { id: true, name: true } },
          destWarehouse: { select: { id: true, name: true } },
        },
      }),
      // Last 10 Stock Adjustments
      prisma.inventoryTransaction.findMany({
        where: { transactionType: "Adjustment" },
        take: 10,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, name: true, email: true } },
          product: { select: { id: true, name: true, sku: true } },
          warehouse: { select: { id: true, name: true } },
        },
      }),
      // Last 10 Warehouse Transfers
      prisma.inventoryTransaction.findMany({
        where: { transactionType: "Transfer" },
        take: 10,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { id: true, name: true, email: true } },
          product: { select: { id: true, name: true, sku: true } },
          warehouse: { select: { id: true, name: true } },
          sourceWarehouse: { select: { id: true, name: true } },
          destWarehouse: { select: { id: true, name: true } },
        },
      }),
    ]);

    // Map aggregated inventory stock per product
    const stockMap: Record<string, number> = {};
    for (const inv of rawInventory) {
      stockMap[inv.productId] = inv._sum.currentStock || 0;
    }

    let totalInventoryQuantity = 0;
    let totalInventoryValue = 0;
    let lowStockProducts = 0;
    let outOfStockProducts = 0;

    for (const p of rawProducts) {
      const currentStock = stockMap[p.id] !== undefined ? stockMap[p.id] : 0;
      const purchasePrice = Number(p.purchasePrice) || 0;

      totalInventoryQuantity += currentStock;
      totalInventoryValue += currentStock * purchasePrice;

      if (currentStock <= 0) {
        outOfStockProducts++;
      } else if (currentStock <= p.minStock) {
        lowStockProducts++;
      }
    }

    // Pending counts (Transfers & Adjustments)
    const pendingTransfers = last10Transfers.filter((t) => t.notes?.toLowerCase().includes("pending")).length;
    const pendingStockAdjustments = last10Adjustments.filter((a) => a.notes?.toLowerCase().includes("pending")).length;

    // Helper to format activity item
    const formatMovement = (item: any) => ({
      id: item.id,
      user: item.user?.name || "System",
      date: item.createdAt.toISOString(),
      warehouse: item.destWarehouse
        ? `${item.sourceWarehouse?.name || "Warehouse"} ➔ ${item.destWarehouse.name}`
        : item.warehouse?.name || "Main Warehouse",
      product: `${item.product?.name || "Product"} (${item.product?.sku || "N/A"})`,
      quantity: item.quantity,
      action: item.transactionType || "Movement",
      status: item.notes?.toLowerCase().includes("pending") ? "Pending" : "Completed",
      notes: item.notes || "",
    });

    return NextResponse.json({
      stats: {
        totalProducts,
        activeProducts,
        totalCategories,
        totalWarehouses,
        totalInventoryQuantity,
        totalInventoryValue: Number(totalInventoryValue.toFixed(2)),
        lowStockProducts,
        outOfStockProducts,
        pendingTransfers,
        pendingStockAdjustments,
      },
      recentActivity: {
        movements: last10Movements.map(formatMovement),
        adjustments: last10Adjustments.map(formatMovement),
        transfers: last10Transfers.map(formatMovement),
      },
    });
  } catch (error: any) {
    console.error("GET /api/dashboard/inventory API error:", error);
    return NextResponse.json(
      { error: "Failed to load inventory dashboard data: " + (error?.message || String(error)) },
      { status: 500 }
    );
  }
}
