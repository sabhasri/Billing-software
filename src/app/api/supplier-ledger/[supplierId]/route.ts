import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

export async function GET(req: NextRequest, { params }: { params: Promise<{ supplierId: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { supplierId } = await params;
    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;

    const statement = await SupplierLedgerEngine.getSupplierStatement(supplierId, startDate, endDate);
    return NextResponse.json({ success: true, data: statement });
  } catch (error: any) {
    console.error("[GET /api/supplier-ledger/[supplierId]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
