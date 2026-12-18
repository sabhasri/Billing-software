import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { InventoryOptimizationEngine } from "@/lib/inventory/InventoryOptimizationEngine";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    if (!body.productId || !body.warehouseId || !body.quantity) {
      return NextResponse.json({ error: "productId, warehouseId, and quantity are required" }, { status: 400 });
    }

    const reservedBatch = await InventoryOptimizationEngine.reserveStock(
      body.productId,
      body.warehouseId,
      Number(body.quantity),
      body.batchId
    );

    return NextResponse.json({ success: true, data: reservedBatch });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
