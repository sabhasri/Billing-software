import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { PurchaseAnalyticsEngine } from "@/lib/purchases/PurchaseAnalyticsEngine";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("purchases.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const searchParams = req.nextUrl.searchParams;
    const range = (searchParams.get("range") || "month") as any;
    const warehouseId = searchParams.get("warehouseId") || undefined;

    const data = await PurchaseAnalyticsEngine.getInventoryAnalytics({
      storeId: user.storeId,
      range,
      warehouseId,
    });

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("GET /api/purchase-analytics/inventory error:", error);
    return NextResponse.json({ success: false, error: error.message || "Server Error" }, { status: 500 });
  }
}
