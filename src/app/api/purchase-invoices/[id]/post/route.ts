import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseInvoiceEngine } from "@/lib/purchases/PurchaseInvoiceEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const postedInvoice = await PurchaseInvoiceEngine.postInvoice(id, user.id);

    return NextResponse.json({ success: true, data: postedInvoice, message: "Purchase invoice posted successfully." });
  } catch (error: any) {
    console.error("[POST /api/purchase-invoices/[id]/post]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
