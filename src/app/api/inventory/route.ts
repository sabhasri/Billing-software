import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const category = searchParams.get("category") || "All";
    const stockStatus = searchParams.get("stockStatus") || "All";
    const warehouse = searchParams.get("warehouse") || "All";

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json([]);

    // Fetch all inventory with product and warehouse info
    const inventoryData = await prisma.inventory.findMany({
      include: {
        product: {
          include: {
            category: { select: { name: true } },
            batches: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { batchNumber: true, expiryDate: true },
            },
          },
        },
        warehouse: { select: { id: true, name: true } },
        batch: { select: { batchNumber: true, expiryDate: true } },
      },
      where: {
        product: {
          storeId: store.id,
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { sku: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
          ...(category !== "All"
            ? { category: { name: category } }
            : {}),
        },
        ...(warehouse !== "All"
          ? { warehouse: { name: warehouse } }
          : {}),
      },
      orderBy: { product: { name: "asc" } },
    });

    // Group by productId, aggregate stock across warehouses
    const productMap: Record<string, any> = {};
    for (const inv of inventoryData) {
      const pid = inv.productId;
      const p = inv.product;
      if (!productMap[pid]) {
        productMap[pid] = {
          id: pid,
          name: p.name,
          sku: p.sku,
          category: p.category.name,
          minStock: p.minStock,
          unit: p.unit,
          purchasePrice: Number(p.purchasePrice),
          sellingPrice: Number(p.sellingPrice),
          status: p.status,
          batchNo: p.batches[0]?.batchNumber || "N/A",
          expiryDate: p.batches[0]?.expiryDate
            ? new Date(p.batches[0].expiryDate).toISOString().substring(0, 10)
            : "N/A",
          totalStock: 0,
          warehouses: [],
        };
      }
      productMap[pid].totalStock += inv.currentStock;
      productMap[pid].warehouses.push({
        warehouseId: inv.warehouse.id,
        warehouseName: inv.warehouse.name,
        stock: inv.currentStock,
        batchNo: inv.batch?.batchNumber || "N/A",
        expiryDate: inv.batch?.expiryDate
          ? new Date(inv.batch.expiryDate).toISOString().substring(0, 10)
          : "N/A",
      });
    }

    let result = Object.values(productMap);

    // Stock status filter
    if (stockStatus !== "All") {
      result = result.filter((p) => {
        if (stockStatus === "In Stock") return p.totalStock > p.minStock;
        if (stockStatus === "Low Stock") return p.totalStock > 0 && p.totalStock <= p.minStock;
        if (stockStatus === "Out of Stock") return p.totalStock <= 0;
        return true;
      });
    }

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("GET Inventory error:", error);
    return NextResponse.json({ error: "Failed to fetch inventory" }, { status: 500 });
  }
}
