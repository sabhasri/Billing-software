import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    if (!body.payableId) return NextResponse.json({ error: "payableId is required" }, { status: 400 });

    const reason = body.reason || "Payable written off";
    const result = await SupplierLedgerEngine.writeoffPayable(body.payableId, user.id, reason);

    return NextResponse.json({ success: true, data: result, message: "Accounts Payable written off successfully." });
  } catch (error: any) {
    console.error("[POST /api/accounts-payable/writeoff]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
