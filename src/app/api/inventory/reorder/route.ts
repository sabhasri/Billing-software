import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { InventoryOptimizationEngine } from "@/lib/inventory/InventoryOptimizationEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, suggestions: [] });

    const { searchParams } = new URL(req.url);
    const warehouseId = searchParams.get("warehouseId") || undefined;

    const data = await InventoryOptimizationEngine.getReorderSuggestions(store.id, warehouseId);
    return NextResponse.json({ success: true, ...data });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const data = await InventoryOptimizationEngine.getReorderSuggestions(store.id);
    return NextResponse.json({ success: true, ...data, message: "Reorder scan completed successfully." });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
