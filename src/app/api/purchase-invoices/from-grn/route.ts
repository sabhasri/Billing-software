import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseInvoiceEngine } from "@/lib/purchases/PurchaseInvoiceEngine";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    if (!body.goodsReceiptId || !body.supplierInvoiceNumber) {
      return NextResponse.json({ error: "goodsReceiptId and supplierInvoiceNumber are required" }, { status: 400 });
    }

    const invoice = await PurchaseInvoiceEngine.createFromGRN(
      body.goodsReceiptId,
      user.id,
      body.supplierInvoiceNumber
    );

    return NextResponse.json({ success: true, data: invoice, message: "Purchase Invoice generated from GRN successfully." });
  } catch (error: any) {
    console.error("[POST /api/purchase-invoices/from-grn]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
