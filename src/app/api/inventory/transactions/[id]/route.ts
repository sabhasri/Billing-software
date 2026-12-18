import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const { id } = await params;

    const t = await prisma.inventoryTransaction.findUnique({
      where: { id },
      include: {
        warehouse: { select: { id: true, name: true, code: true, location: true } },
        sourceWarehouse: { select: { id: true, name: true, code: true } },
        destWarehouse: { select: { id: true, name: true, code: true } },
        product: { select: { id: true, name: true, sku: true, barcode: true, brand: true, category: true, unit: true, purchasePrice: true, sellingPrice: true } },
        user: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
      },
    });

    if (!t) {
      return NextResponse.json({ error: "Stock movement transaction not found" }, { status: 404 });
    }

    const transactionNo = t.transactionNo || `TXN-LEGACY-${t.id.substring(0, 6).toUpperCase()}`;
    const unitCost = Number(t.unitCost) || Number(t.product.purchasePrice) || 0;
    const totalValue = Number(t.totalValue) || Math.abs(t.quantity * unitCost);

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Movement Viewed",
        description: `Viewed details for stock movement #${transactionNo} (${t.product.name})`,
        referenceId: t.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      id: t.id,
      transactionNo,
      date: t.createdAt.toISOString(),
      productId: t.productId,
      product: {
        id: t.product.id,
        name: t.product.name,
        sku: t.product.sku,
        barcode: t.product.barcode || "",
        brand: t.product.brand || "Generic",
        category: t.product.category.name,
        unit: t.product.unit,
        purchasePrice: Number(t.product.purchasePrice),
        sellingPrice: Number(pSelling(t.product.sellingPrice)),
      },
      warehouse: {
        id: t.warehouse.id,
        name: t.warehouse.name,
        code: t.warehouse.code || "",
      },
      sourceWarehouse: t.sourceWarehouse ? { id: t.sourceWarehouse.id, name: t.sourceWarehouse.name } : null,
      destWarehouse: t.destWarehouse ? { id: t.destWarehouse.id, name: t.destWarehouse.name } : null,
      user: {
        id: t.user.id,
        name: t.user.name,
        email: t.user.email,
        role: t.user.role?.name || "Staff",
      },
      movementType: t.movementType || t.transactionType,
      transactionType: t.transactionType,
      referenceType: t.referenceType || "Manual",
      referenceId: t.referenceId || null,
      previousStock: t.previousStock,
      quantity: t.quantity,
      newStock: t.newStock || t.previousStock + t.quantity,
      unitCost,
      totalValue,
      remarks: t.remarks || t.notes || "",
      status: t.status || "Completed",
      createdAt: t.createdAt.toISOString(),
    });
  } catch (error: any) {
    console.error("GET /api/inventory/transactions/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch transaction details" }, { status: 500 });
  }
}

function pSelling(val: any) {
  return Number(val) || 0;
}
