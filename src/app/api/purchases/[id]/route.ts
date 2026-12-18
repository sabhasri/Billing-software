import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const poUpdateSchema = z.object({
  status: z.enum(["Draft", "Pending Approval", "Approved", "Rejected", "Ordered", "Completed", "Cancelled"]),
  actionName: z.string().optional(),
  comments: z.string().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { id } = await params;
    const po = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: { select: { id: true, name: true } },
        warehouse: { select: { id: true, name: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, unit: true } },
          },
        },
        approvals: {
          include: {
            user: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!po) {
      return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    }

    return NextResponse.json({
      id: po.id,
      poNumber: po.poNumber,
      supplierId: po.supplierId,
      supplierName: po.supplier.name,
      warehouseId: po.warehouseId,
      warehouse: po.warehouse.name,
      orderDate: po.orderDate.toISOString().substring(0, 10),
      expectedDeliveryDate: po.expectedDeliveryDate ? po.expectedDeliveryDate.toISOString().substring(0, 10) : "N/A",
      subtotal: Number(po.subtotal),
      cgst: Number(po.cgst),
      sgst: Number(po.sgst),
      total: Number(po.total),
      status: po.status,
      items: po.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.product.name,
        sku: i.product.sku,
        unit: i.product.unit,
        quantity: i.quantity,
        receivedQuantity: i.receivedQuantity,
        purchasePrice: Number(i.purchasePrice),
        gstRate: Number(i.gstRate),
        total: Number(i.total),
      })),
      approvalHistory: po.approvals.map((a) => ({
        date: a.createdAt.toISOString().substring(0, 10),
        action: a.action,
        user: a.user.name,
        comments: a.comments || "",
      })),
    });
  } catch (error: any) {
    console.error("GET Purchase detail error:", error);
    return NextResponse.json({ error: "Failed to fetch purchase order detail" }, { status: 500 });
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
    const validation = poUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { status, actionName, comments } = validation.data;

    const existing = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { supplier: { select: { storeId: true, name: true } } },
    });

    if (!existing) {
      return NextResponse.json({ error: "Purchase Order not found" }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedPO = await tx.purchaseOrder.update({
        where: { id },
        data: { status },
      });

      // Map actions
      const finalActionName = actionName || (
        status === "Pending Approval" ? "Submitted for Approval" :
        status === "Approved" ? "Approved" :
        status === "Rejected" ? "Rejected" :
        status === "Ordered" ? "Issued PO (Order)" :
        status === "Cancelled" ? "Cancelled" : "Updated"
      );

      await tx.pOApprovalHistory.create({
        data: {
          purchaseOrderId: id,
          userId: user.id,
          action: finalActionName,
          comments: comments || null,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Purchases",
        action: status === "Approved" ? "Approve Purchase" : "PO Update",
        description: `Updated Purchase Order ${existing.poNumber} status to '${status}'. Action: ${finalActionName}`,
        referenceId: existing.id,
        tx,
      });

      return updatedPO;
    });

    return NextResponse.json({
      message: "Purchase Order updated successfully",
      id: updated.id,
      status: updated.status,
    });
  } catch (error: any) {
    console.error("PUT Purchase detail error:", error);
    return NextResponse.json({ error: "Failed to update purchase order" }, { status: 500 });
  }
}
