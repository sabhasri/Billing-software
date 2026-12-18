import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseReturnEngine } from "@/lib/purchases/PurchaseReturnEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = body.reason || "Purchase return cancelled";

    const purchaseReturn = await PurchaseReturnEngine.cancelReturn(id, user.id, reason);

    return NextResponse.json({ success: true, data: purchaseReturn, message: "Purchase Return cancelled & reversed successfully." });
  } catch (error: any) {
    console.error("[POST /api/purchase-returns/[id]/cancel]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
