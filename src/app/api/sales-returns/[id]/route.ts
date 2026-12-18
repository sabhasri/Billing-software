import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { SalesReturnEngine } from "@/lib/sales/SalesReturnEngine";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;

    const salesReturn = await prisma.salesReturn.findUnique({
      where: { id },
      include: {
        customer: true,
        sale: {
          include: {
            items: true
          }
        },
        warehouse: true,
        user: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, sellingPrice: true, gstRate: true } },
            saleItem: true,
          },
        },
      },
    });

    if (!salesReturn) {
      return NextResponse.json({ error: "Sales Return not found" }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: salesReturn,
    });
  } catch (error: any) {
    console.error("[GET /api/sales-returns/[id]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();

    if (body.action === "cancel") {
      const cancelledReturn = await SalesReturnEngine.cancelReturn(id, user.id);
      return NextResponse.json({
        success: true,
        data: cancelledReturn,
        message: `Sales Return '${cancelledReturn.returnNumber}' cancelled successfully.`
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error: any) {
    console.error("[PUT /api/sales-returns/[id]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
