import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "PR"; // "PR" | "PO"

    if (type === "PR") {
      const pr = await prisma.purchaseRequest.findUnique({
        where: { id },
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          warehouse: { select: { id: true, name: true } },
          requestedBy: { select: { id: true, name: true, email: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
          approvals: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
        },
      });
      if (!pr) return NextResponse.json({ error: "Requisition not found" }, { status: 404 });
      return NextResponse.json({ success: true, data: pr, documentType: "PR" });
    } else {
      const po = await prisma.purchaseOrder.findUnique({
        where: { id },
        include: {
          supplier: { select: { id: true, name: true, phone: true, email: true } },
          warehouse: { select: { id: true, name: true } },
          purchaseRequest: { select: { id: true, prNumber: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true } } } },
          approvals: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
        },
      });
      if (!po) return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
      return NextResponse.json({ success: true, data: po, documentType: "PO" });
    }
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
