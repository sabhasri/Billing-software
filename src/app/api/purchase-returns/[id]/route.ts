import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const purchaseReturn = await prisma.purchaseReturn.findUnique({
      where: { id },
      include: {
        supplier: true,
        warehouse: true,
        user: { select: { id: true, name: true, email: true } },
        goodsReceipt: true,
        purchaseInvoice: true,
        items: {
          include: {
            product: true,
          },
        },
      },
    });

    if (!purchaseReturn) return NextResponse.json({ error: "Purchase Return not found" }, { status: 404 });
    return NextResponse.json({ success: true, data: purchaseReturn });
  } catch (error: any) {
    console.error("[GET /api/purchase-returns/[id]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const purchaseReturn = await prisma.purchaseReturn.findUnique({ where: { id } });
    if (!purchaseReturn) return NextResponse.json({ error: "Purchase Return not found" }, { status: 404 });

    if (purchaseReturn.status === "Posted") {
      return NextResponse.json({ error: "Cannot delete a posted purchase return. Use Cancel instead." }, { status: 400 });
    }

    await prisma.purchaseReturn.delete({ where: { id } });
    return NextResponse.json({ success: true, message: "Draft purchase return deleted successfully." });
  } catch (error: any) {
    console.error("[DELETE /api/purchase-returns/[id]]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
