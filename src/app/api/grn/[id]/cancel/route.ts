import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const updated = await PurchaseEngine.cancelGRN(id, user.id, body.remarks);

    return NextResponse.json({ success: true, data: updated });
  } catch (error: any) {
    console.error("[POST /api/grn/:id/cancel]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
