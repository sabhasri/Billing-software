import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseReturnEngine } from "@/lib/purchases/PurchaseReturnEngine";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const purchaseReturn = await PurchaseReturnEngine.postReturn(id, user.id);

    return NextResponse.json({ success: true, data: purchaseReturn, message: "Purchase Return posted successfully." });
  } catch (error: any) {
    console.error("[POST /api/purchase-returns/[id]/post]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
