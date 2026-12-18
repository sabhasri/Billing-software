import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { ApprovalEngine } from "@/lib/purchases/ApprovalEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, pendingItems: [], summaryStats: {} });

    const { searchParams } = new URL(req.url);
    const view = searchParams.get("view") || "dashboard"; // "dashboard" | "history"

    if (view === "history") {
      const approvalType = searchParams.get("approvalType") || "All";
      const action = searchParams.get("action") || "All";
      const search = searchParams.get("search") || "";
      const startDate = searchParams.get("startDate") || "";
      const endDate = searchParams.get("endDate") || "";
      const page = parseInt(searchParams.get("page") || "1", 10);
      const limit = parseInt(searchParams.get("limit") || "50", 10);

      const historyData = await ApprovalEngine.getApprovalHistory(store.id, {
        approvalType,
        action,
        search,
        startDate,
        endDate,
        page,
        limit,
      });

      return NextResponse.json({ success: true, ...historyData });
    }

    // Default Dashboard view
    const dashboardData = await ApprovalEngine.getApprovalDashboardData(store.id, user.id);
    return NextResponse.json({ success: true, ...dashboardData });
  } catch (error: any) {
    console.error("[GET /api/purchase-approvals]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
