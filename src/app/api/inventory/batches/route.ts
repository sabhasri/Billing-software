import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { InventoryOptimizationEngine } from "@/lib/inventory/InventoryOptimizationEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [] });

    const { searchParams } = new URL(req.url);
    const warehouseId = searchParams.get("warehouseId") || "";
    const productId = searchParams.get("productId") || "";
    const status = searchParams.get("status") || "All";
    const view = searchParams.get("view") || "all"; // "all" | "expiry"

    if (view === "expiry") {
      const expiryData = await InventoryOptimizationEngine.getExpiryAlerts(store.id, 30);
      return NextResponse.json({ success: true, ...expiryData });
    }

    const where: any = {};
    if (warehouseId) where.warehouseId = warehouseId;
    if (productId) where.productId = productId;
    if (status !== "All" && status !== "all") where.status = status;

    const batches = await prisma.inventoryBatch.findMany({
      where,
      orderBy: [{ expiryDate: "asc" }, { createdAt: "desc" }],
      include: {
        product: { select: { id: true, name: true, sku: true } },
        warehouse: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ success: true, data: batches, total: batches.length });
  } catch (error: any) {
    console.error("[GET /api/inventory/batches]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
