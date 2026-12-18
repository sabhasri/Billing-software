import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const { prId } = body;
    if (!prId) return NextResponse.json({ error: "prId is required" }, { status: 400 });

    const po = await PurchaseEngine.createPOFromPR(prId, user.id);
    return NextResponse.json({ success: true, data: po });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
