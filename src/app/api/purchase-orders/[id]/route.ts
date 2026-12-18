import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true, phone: true, email: true } },
        warehouse: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true, gstRate: true } } } },
        approvals: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
        grns: { include: { items: { include: { product: { select: { name: true } } } } } },
        supplierPayable: true,
      },
    });
    if (!po) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, data: po });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const result = await PurchaseEngine.updatePurchaseOrder(id, {
      userId: user.id,
      supplierId: body.supplierId,
      warehouseId: body.warehouseId,
      expectedDeliveryDate: body.expectedDeliveryDate,
      terms: body.terms,
      remarks: body.remarks,
      items: body.items,
      discountAmount: body.discountAmount,
      cgst: body.cgst,
      sgst: body.sgst,
      shippingCharge: body.shippingCharge,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const { action, comments } = body;

    if (action === "approve") {
      const result = await PurchaseEngine.approvePO(id, user.id, comments);
      return NextResponse.json({ success: true, data: result });
    }
    if (action === "send") {
      const result = await PurchaseEngine.sendPO(id, user.id, comments);
      return NextResponse.json({ success: true, data: result });
    }
    if (action === "cancel") {
      const result = await PurchaseEngine.cancelPO(id, user.id, comments);
      return NextResponse.json({ success: true, data: result });
    }
    if (action === "close") {
      const result = await prisma.purchaseOrder.update({ where: { id }, data: { status: "Completed" } });
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const po = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!po) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (po.status !== "Draft") return NextResponse.json({ error: "Only Draft Purchase Orders can be deleted." }, { status: 400 });

    await prisma.purchaseOrder.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
