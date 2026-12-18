import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const grn = await prisma.goodsReceiptNote.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true, phone: true, email: true } },
        warehouse: { select: { id: true, name: true } },
        purchaseOrder: { select: { id: true, poNumber: true, status: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            batch: true,
          },
        },
      },
    });

    if (!grn) return NextResponse.json({ error: "GRN not found" }, { status: 404 });
    return NextResponse.json({ success: true, data: grn });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const grn = await prisma.goodsReceiptNote.findUnique({ where: { id } });
    if (!grn) return NextResponse.json({ error: "GRN not found" }, { status: 404 });
    if (grn.status !== "Draft") {
      return NextResponse.json({ error: "Only Draft Goods Receipt Notes can be deleted." }, { status: 400 });
    }

    await prisma.goodsReceiptNote.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
