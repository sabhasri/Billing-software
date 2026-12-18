import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseEngine } from "@/lib/purchases/PurchaseEngine";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const pr = await prisma.purchaseRequest.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        warehouse: { select: { id: true, name: true } },
        requestedBy: { select: { id: true, name: true } },
        items: { include: { product: { select: { name: true, sku: true, purchasePrice: true } } } },
        approvals: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      },
    });
    if (!pr) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, data: pr });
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
    const result = await PurchaseEngine.updatePurchaseRequest(id, {
      userId: user.id,
      warehouseId: body.warehouseId,
      supplierId: body.supplierId,
      department: body.department,
      priority: body.priority,
      remarks: body.remarks,
      items: body.items,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const { action, comments } = body;

    if (action === "submit") {
      const result = await PurchaseEngine.submitPR(id, user.id);
      return NextResponse.json({ success: true, data: result });
    }
    if (action === "approve") {
      const result = await PurchaseEngine.approvePR(id, user.id, comments);
      return NextResponse.json({ success: true, data: result });
    }
    if (action === "reject") {
      const result = await PurchaseEngine.rejectPR(id, user.id, comments);
      return NextResponse.json({ success: true, data: result });
    }
    if (action === "cancel") {
      const result = await prisma.purchaseRequest.update({ where: { id }, data: { status: "Cancelled" } });
      return NextResponse.json({ success: true, data: result });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const pr = await prisma.purchaseRequest.findUnique({ where: { id } });
    if (!pr) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (pr.status !== "Draft") return NextResponse.json({ error: "Only Draft PRs can be deleted." }, { status: 400 });

    await prisma.purchaseRequest.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
}
