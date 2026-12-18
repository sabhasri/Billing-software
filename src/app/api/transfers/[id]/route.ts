import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const updateTransferSchema = z.object({
  priority: z.enum(["Low", "Normal", "High", "Urgent"]).optional(),
  expectedTransferDate: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  status: z.enum(["Draft", "Pending Approval"]).optional(),
  items: z
    .array(
      z.object({
        productId: z.string(),
        requestedQuantity: z.number().int().positive(),
        remarks: z.string().optional().nullable(),
      })
    )
    .optional(),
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

    const t = await prisma.stockTransfer.findUnique({
      where: { id },
      include: {
        sourceWarehouse: { select: { id: true, name: true, code: true, location: true } },
        destinationWarehouse: { select: { id: true, name: true, code: true, location: true } },
        requestedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
        approvedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
        receivedBy: { select: { id: true, name: true, email: true, role: { select: { name: true } } } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, barcode: true, unit: true, purchasePrice: true, sellingPrice: true } },
          },
        },
      },
    });

    if (!t) {
      return NextResponse.json({ error: "Stock transfer record not found" }, { status: 404 });
    }

    // Fetch live inventory stock for each product in source & destination warehouses
    const productIds = t.items.map((i) => i.productId);
    const [sourceInvs, destInvs] = await Promise.all([
      prisma.inventory.findMany({
        where: { warehouseId: t.sourceWarehouseId, productId: { in: productIds } },
      }),
      prisma.inventory.findMany({
        where: { warehouseId: t.destinationWarehouseId, productId: { in: productIds } },
      }),
    ]);

    const sourceStockMap: Record<string, number> = {};
    const destStockMap: Record<string, number> = {};

    for (const inv of sourceInvs) sourceStockMap[inv.productId] = inv.currentStock;
    for (const inv of destInvs) destStockMap[inv.productId] = inv.currentStock;

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Viewed",
        description: `Viewed details for stock transfer #${t.transferNo} (${t.sourceWarehouse.name} ➔ ${t.destinationWarehouse.name})`,
        referenceId: t.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      id: t.id,
      transferNo: t.transferNo,
      sourceWarehouse: t.sourceWarehouse,
      destinationWarehouse: t.destinationWarehouse,
      requestedBy: {
        id: t.requestedBy.id,
        name: t.requestedBy.name,
        email: t.requestedBy.email,
        role: t.requestedBy.role?.name || "Staff",
      },
      approvedBy: t.approvedBy
        ? { id: t.approvedBy.id, name: t.approvedBy.name, email: t.approvedBy.email, role: t.approvedBy.role?.name || "Staff" }
        : null,
      receivedBy: t.receivedBy
        ? { id: t.receivedBy.id, name: t.receivedBy.name, email: t.receivedBy.email, role: t.receivedBy.role?.name || "Staff" }
        : null,
      status: t.status,
      priority: t.priority,
      remarks: t.remarks || "",
      expectedTransferDate: t.expectedTransferDate ? t.expectedTransferDate.toISOString().split("T")[0] : null,
      shippedAt: t.shippedAt ? t.shippedAt.toISOString() : null,
      receivedAt: t.receivedAt ? t.receivedAt.toISOString() : null,
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
      items: t.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        productName: i.product.name,
        sku: i.product.sku,
        barcode: i.product.barcode || "",
        unit: i.product.unit,
        purchasePrice: Number(i.product.purchasePrice),
        sourceCurrentStock: sourceStockMap[i.productId] || 0,
        destCurrentStock: destStockMap[i.productId] || 0,
        requestedQuantity: i.requestedQuantity,
        approvedQuantity: i.approvedQuantity,
        shippedQuantity: i.shippedQuantity,
        receivedQuantity: i.receivedQuantity,
        damagedQuantity: i.damagedQuantity,
        remarks: i.remarks || "",
      })),
    });
  } catch (error: any) {
    console.error("GET /api/transfers/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch transfer details" }, { status: 500 });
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
    const existing = await prisma.stockTransfer.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Transfer record not found" }, { status: 404 });
    }

    // IMMUTABILITY CHECK
    if (
      existing.status === "Approved" ||
      existing.status === "In Transit" ||
      existing.status === "Completed" ||
      existing.status === "Rejected" ||
      existing.status === "Cancelled"
    ) {
      return NextResponse.json(
        { error: `Cannot edit transfer #${existing.transferNo}. Transfers with status '${existing.status}' are immutable.` },
        { status: 400 }
      );
    }

    const body = await req.json();
    const validation = updateTransferSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const updatedTransfer = await prisma.$transaction(async (tx) => {
      if (data.items) {
        await tx.stockTransferItem.deleteMany({ where: { transferId: id } });
        await tx.stockTransferItem.createMany({
          data: data.items.map((i) => ({
            transferId: id,
            productId: i.productId,
            requestedQuantity: i.requestedQuantity,
            approvedQuantity: i.requestedQuantity,
            remarks: i.remarks || null,
          })),
        });
      }

      const transfer = await tx.stockTransfer.update({
        where: { id },
        data: {
          priority: data.priority || existing.priority,
          expectedTransferDate: data.expectedTransferDate ? new Date(data.expectedTransferDate) : existing.expectedTransferDate,
          remarks: data.remarks !== undefined ? data.remarks : existing.remarks,
          status: data.status || existing.status,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Updated",
        description: `Updated stock transfer #${transfer.transferNo}`,
        referenceId: transfer.id,
        tx,
      });

      return transfer;
    });

    return NextResponse.json(updatedTransfer);
  } catch (error: any) {
    console.error("PUT /api/transfers/:id error:", error);
    return NextResponse.json({ error: "Failed to update transfer record" }, { status: 500 });
  }
}
