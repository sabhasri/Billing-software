import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const { id } = await params;

    const wh = await prisma.warehouse.findUnique({
      where: { id },
      select: { id: true, name: true, code: true },
    });

    if (!wh) {
      return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "All";
    const stockStatus = searchParams.get("stockStatus") || "All";

    const inventoryRecords = await prisma.inventory.findMany({
      where: {
        warehouseId: id,
        product: {
          status: { not: "Deleted" },
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { sku: { contains: search, mode: "insensitive" } },
                  { barcode: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
          ...(category !== "All" ? { category: { name: category } } : {}),
        },
      },
      include: {
        product: {
          include: { category: true },
        },
      },
      orderBy: { product: { name: "asc" } },
    });

    let items = inventoryRecords.map((inv) => {
      const p = inv.product;
      const currentStock = inv.currentStock;
      const reservedStock = p.reservedStock || 0;
      const availableStock = Math.max(0, currentStock - reservedStock);
      const purchasePrice = Number(p.purchasePrice) || 0;
      const inventoryValue = currentStock * purchasePrice;

      let status = "Healthy";
      if (currentStock <= 0) status = "Out of Stock";
      else if (currentStock <= p.minStock) status = "Low Stock";

      return {
        id: inv.id,
        productId: p.id,
        sku: p.sku,
        barcode: p.barcode || "",
        name: p.name,
        category: p.category.name,
        unit: p.unit,
        currentStock,
        reservedStock,
        availableStock,
        reorderLevel: p.reorderLevel || p.minStock,
        purchasePrice,
        sellingPrice: Number(p.sellingPrice),
        inventoryValue: Number(inventoryValue.toFixed(2)),
        stockStatus: status,
      };
    });

    if (stockStatus !== "All") {
      items = items.filter((item) => item.stockStatus === stockStatus);
    }

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Warehouse",
        action: "Warehouse Inventory Viewed",
        description: `Viewed stock inventory for warehouse "${wh.name}" (${items.length} items)`,
        referenceId: wh.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      warehouse: wh,
      inventory: items,
      totalCount: items.length,
    });
  } catch (error: any) {
    console.error("GET /api/warehouses/:id/inventory error:", error);
    return NextResponse.json({ error: "Failed to fetch warehouse inventory" }, { status: 500 });
  }
}
