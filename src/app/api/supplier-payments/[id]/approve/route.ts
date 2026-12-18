import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierPaymentEngine } from "@/lib/purchases/SupplierPaymentEngine";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const payment = await SupplierPaymentEngine.approvePayment(id, user.id);

    return NextResponse.json({ success: true, data: payment, message: "Payment approved successfully." });
  } catch (error: any) {
    console.error("[POST /api/supplier-payments/[id]/approve]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
