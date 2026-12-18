import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseInvoiceEngine } from "@/lib/purchases/PurchaseInvoiceEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = body.reason || "Cancelled by user";

    const cancelledInvoice = await PurchaseInvoiceEngine.cancelInvoice(id, user.id, reason);

    return NextResponse.json({ success: true, data: cancelledInvoice, message: "Purchase invoice cancelled successfully." });
  } catch (error: any) {
    console.error("[POST /api/purchase-invoices/[id]/cancel]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
