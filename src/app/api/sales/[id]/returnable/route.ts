import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { SalesReturnEngine } from "@/lib/sales/SalesReturnEngine";

/**
 * Returns the line items of a Sale that are still eligible to be returned,
 * accounting for quantities already returned on any prior Posted/Approved
 * Sales Return against the same invoice. Powers the "New Sales Return" form.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const result = await SalesReturnEngine.getReturnableItems(id);

    if (!result) {
      return NextResponse.json({ error: "Sale not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      sale: {
        id: result.sale.id,
        invoiceNumber: result.sale.invoiceNumber,
        customerId: result.sale.customerId,
        total: Number(result.sale.total),
        paymentMode: result.sale.paymentMode,
        status: result.sale.status,
      },
      items: result.items,
    });
  } catch (error: any) {
    console.error("[GET /api/sales/[id]/returnable]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
