import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { InvoiceDeliveryService } from "@/lib/services/invoiceDeliveryService";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthenticated" }, { status: 401 });
    }

    const { invoiceId } = await params;
    const history = await InvoiceDeliveryService.getDeliveryHistory(invoiceId);

    return NextResponse.json({ success: true, history });
  } catch (error: any) {
    console.error("[GET /api/invoices/[invoiceId]/delivery-history error]:", error);
    return NextResponse.json({ success: false, error: "Failed to fetch delivery history" }, { status: 500 });
  }
}
