import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { PurchaseAnalyticsEngine } from "@/lib/purchases/PurchaseAnalyticsEngine";
import { createAuditLog } from "@/lib/audit";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const searchParams = req.nextUrl.searchParams;
    const reportType = searchParams.get("reportType") || "supplier_purchase";
    const range = (searchParams.get("range") || "month") as any;
    const search = searchParams.get("search") || undefined;
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "20", 10);

    const data = await PurchaseAnalyticsEngine.getReportData({
      storeId: user.storeId,
      reportType,
      range,
      search,
      page,
      limit,
    });

    await createAuditLog({
      userId: user.id,
      module: "Purchase Analytics",
      action: "Report Generation",
      description: `Generated report "${reportType}"`,
    });

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("GET /api/purchase-analytics/reports error:", error);
    return NextResponse.json({ success: false, error: error.message || "Server Error" }, { status: 500 });
  }
}
