import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { ApprovalEngine } from "@/lib/purchases/ApprovalEngine";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const type = (body.approvalType || body.type || "PR").toUpperCase() as "PR" | "PO";
    const level = parseInt(body.approvalLevel || "1", 10);

    const result = await ApprovalEngine.processApproval({
      storeId: store.id,
      userId: user.id,
      approvalType: type,
      referenceId: id,
      action: "Request Changes",
      approvalLevel: level,
      remarks: body.remarks || body.comments || undefined,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    console.error("[POST /api/purchase-approvals/:id/request-changes]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
