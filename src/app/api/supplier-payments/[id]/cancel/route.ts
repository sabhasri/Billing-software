import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierPaymentEngine } from "@/lib/purchases/SupplierPaymentEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = body.reason || "Supplier payment cancelled";

    const payment = await SupplierPaymentEngine.cancelPayment(id, user.id, reason);

    return NextResponse.json({ success: true, data: payment, message: "Payment cancelled & reversed successfully." });
  } catch (error: any) {
    console.error("[POST /api/supplier-payments/[id]/cancel]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
