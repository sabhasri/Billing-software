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
    const categoryId = searchParams.get("categoryId") || undefined;
    const brand = searchParams.get("brand") || undefined;

    const data = await PurchaseAnalyticsEngine.getProductAnalytics({
      storeId: user.storeId,
      range,
      categoryId,
      brand,
    });

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("GET /api/purchase-analytics/products error:", error);
    return NextResponse.json({ success: false, error: error.message || "Server Error" }, { status: 500 });
  }
}
