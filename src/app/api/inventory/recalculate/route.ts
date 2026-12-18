import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { syncInventory } from "@/lib/inventorySync";

export async function POST(_req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const products = await prisma.product.findMany({
      where: { storeId: store.id },
      select: { id: true, warehouseId: true },
    });

    const warehouses = await prisma.warehouse.findMany({
      where: { storeId: store.id },
      select: { id: true },
    });

    let syncCount = 0;
    for (const prod of products) {
      for (const wh of warehouses) {
        await syncInventory(prod.id, wh.id);
        syncCount++;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Recalculated inventory balances for ${products.length} products across ${warehouses.length} warehouses (${syncCount} sync operations).`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
