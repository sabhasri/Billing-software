import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { PurchaseAnalyticsEngine } from "@/lib/purchases/PurchaseAnalyticsEngine";
import { createAuditLog } from "@/lib/audit";
import { z } from "zod";

const querySchema = z.object({
  range: z.enum(["today", "week", "month", "quarter", "year", "custom"]).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  warehouseId: z.string().optional(),
  supplierId: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("purchases.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const searchParams = req.nextUrl.searchParams;
    const parsed = querySchema.safeParse({
      range: searchParams.get("range") || undefined,
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      warehouseId: searchParams.get("warehouseId") || undefined,
      supplierId: searchParams.get("supplierId") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid query parameters", details: parsed.error.format() }, { status: 400 });
    }

    const data = await PurchaseAnalyticsEngine.getDashboardData({
      storeId: user.storeId,
      ...parsed.data,
    });

    await createAuditLog({
      userId: user.id,
      module: "Purchase Analytics",
      action: "Dashboard Access",
      description: `Accessed Purchase Executive Dashboard (${parsed.data.range || "month"})`,
    });

    return NextResponse.json({ success: true, data });
  } catch (error: any) {
    console.error("GET /api/purchase-analytics/dashboard error:", error);
    return NextResponse.json({ success: false, error: error.message || "Server Error" }, { status: 500 });
  }
}
