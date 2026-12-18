import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const updateAdjustmentSchema = z.object({
  reason: z.string().optional(),
  remarks: z.string().optional().nullable(),
  adjustmentQuantity: z.number().int().positive().optional(),
  attachments: z.array(z.string()).optional(),
  status: z.enum(["Draft", "Pending Approval"]).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const { id } = await params;

    const adj = await prisma.inventoryAdjustment.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, name: true, code: true, location: true } },
        product: { select: { id: true, name: true, sku: true, barcode: true, category: true, unit: true, purchasePrice: true, sellingPrice: true } },
        requestedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
        approvedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
      },
    });

    if (!adj) {
      return NextResponse.json({ error: "Inventory adjustment record not found" }, { status: 404 });
    }

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Adjustment Viewed",
        description: `Viewed details for adjustment #${adj.adjustmentNo} (${adj.product.name})`,
        referenceId: adj.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      id: adj.id,
      adjustmentNo: adj.adjustmentNo,
      warehouse: adj.warehouse,
      product: {
        id: adj.product.id,
        name: adj.product.name,
        sku: adj.product.sku,
        barcode: adj.product.barcode || "",
        category: adj.product.category.name,
        unit: adj.product.unit,
        purchasePrice: Number(adj.product.purchasePrice),
        sellingPrice: Number(adj.product.sellingPrice),
      },
      requestedBy: {
        id: adj.requestedBy.id,
        name: adj.requestedBy.name,
        email: adj.requestedBy.email,
        role: adj.requestedBy.role?.name || "Staff",
      },
      approvedBy: adj.approvedBy
        ? {
            id: adj.approvedBy.id,
            name: adj.approvedBy.name,
            email: adj.approvedBy.email,
            role: adj.approvedBy.role?.name || "Staff",
          }
        : null,
      adjustmentType: adj.adjustmentType,
      reason: adj.reason,
      remarks: adj.remarks || "",
      oldQuantity: adj.oldQuantity,
      adjustmentQuantity: adj.adjustmentQuantity,
      newQuantity: adj.newQuantity,
      unitCost: Number(adj.unitCost),
      totalValue: Number(adj.totalValue),
      status: adj.status,
      attachments: adj.attachments,
      createdAt: adj.createdAt.toISOString(),
      updatedAt: adj.updatedAt.toISOString(),
      approvedAt: adj.approvedAt ? adj.approvedAt.toISOString() : null,
    });
  } catch (error: any) {
    console.error("GET /api/inventory/adjustments/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch adjustment details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.inventoryAdjustment.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Adjustment record not found" }, { status: 404 });
    }

    // IMMUTABILITY CHECK
    if (existing.status === "Approved" || existing.status === "Rejected" || existing.status === "Cancelled") {
      return NextResponse.json(
        { error: `Cannot modify adjustment #${existing.adjustmentNo}. Finalized adjustments with status '${existing.status}' are immutable.` },
        { status: 400 }
      );
    }

    const body = await req.json();
    const validation = updateAdjustmentSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    let adjustmentQuantity = existing.adjustmentQuantity;
    let newQuantity = existing.newQuantity;
    let totalValue = Number(existing.totalValue);

    if (data.adjustmentQuantity !== undefined) {
      const isIncrease = existing.adjustmentType === "Increase" || existing.adjustmentType === "Stock Count";
      const delta = isIncrease ? data.adjustmentQuantity : -data.adjustmentQuantity;
      newQuantity = existing.oldQuantity + delta;
      if (newQuantity < 0) {
        return NextResponse.json(
          { error: `Cannot reduce stock below zero. Current stock: ${existing.oldQuantity}` },
          { status: 400 }
        );
      }
      adjustmentQuantity = delta;
      totalValue = Math.abs(delta * Number(existing.unitCost));
    }

    const updatedAdj = await prisma.$transaction(async (tx) => {
      const adj = await tx.inventoryAdjustment.update({
        where: { id },
        data: {
          reason: data.reason !== undefined ? data.reason.trim() : existing.reason,
          remarks: data.remarks !== undefined ? data.remarks : existing.remarks,
          adjustmentQuantity,
          newQuantity,
          totalValue,
          attachments: data.attachments !== undefined ? data.attachments : existing.attachments,
          status: data.status || existing.status,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Adjustment Updated",
        description: `Updated adjustment #${adj.adjustmentNo} (Status: ${adj.status})`,
        referenceId: adj.id,
        tx,
      });

      return adj;
    });

    return NextResponse.json(updatedAdj);
  } catch (error: any) {
    console.error("PUT /api/inventory/adjustments/:id error:", error);
    return NextResponse.json({ error: "Failed to update adjustment record" }, { status: 500 });
  }
}
