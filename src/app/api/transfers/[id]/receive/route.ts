import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { recordStockMovement } from "@/lib/stockMovement";
import { z } from "zod";

const receiveSchema = z.object({
  items: z.array(
    z.object({
      itemId: z.string(),
      receivedQuantity: z.number().int().min(0),
      damagedQuantity: z.number().int().min(0).default(0),
      remarks: z.string().optional().nullable(),
    })
  ).min(1, "Receiving items list is required"),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const t = await prisma.stockTransfer.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        sourceWarehouse: true,
        destinationWarehouse: true,
      },
    });

    if (!t) {
      return NextResponse.json({ error: "Stock transfer record not found" }, { status: 404 });
    }

    if (t.status !== "In Transit" && t.status !== "Approved") {
      return NextResponse.json({ error: `Cannot receive transfer #${t.transferNo} because its status is '${t.status}'.` }, { status: 400 });
    }

    const body = await req.json();
    const validation = receiveSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;
    const itemReceiveMap: Record<string, { receivedQuantity: number; damagedQuantity: number }> = {};

    for (const i of data.items) {
      itemReceiveMap[i.itemId] = {
        receivedQuantity: i.receivedQuantity,
        damagedQuantity: i.damagedQuantity || 0,
      };
    }

    const completedTransfer = await prisma.$transaction(async (tx) => {
      let isPartial = false;

      for (const item of t.items) {
        const rData = itemReceiveMap[item.id] || {
          receivedQuantity: item.shippedQuantity || item.requestedQuantity,
          damagedQuantity: 0,
        };

        const recQty = rData.receivedQuantity;
        const damQty = rData.damagedQuantity;
        const totalShipped = item.shippedQuantity || item.requestedQuantity;

        if (recQty < totalShipped) isPartial = true;

        // 1. Get or create inventory record at Destination Warehouse
        let inv = await tx.inventory.findFirst({
          where: { warehouseId: t.destinationWarehouseId, productId: item.productId },
        });

        if (!inv) {
          inv = await tx.inventory.create({
            data: { warehouseId: t.destinationWarehouseId, productId: item.productId, currentStock: 0 },
          });
        }

        const currentStock = inv.currentStock;
        const newStock = currentStock + recQty;

        // 2. Increase stock at Destination Warehouse
        await tx.inventory.update({
          where: { id: inv.id },
          data: { currentStock: newStock },
        });

        // 3. Update transfer item received quantity
        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: {
            receivedQuantity: recQty,
            damagedQuantity: damQty,
          },
        });

        // 4. Record "Transfer In" Stock Movement
        const txnNo = `TXN-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;
        const pCost = Number(item.product.purchasePrice) || 0;

        await tx.inventoryTransaction.create({
          data: {
            transactionNo: txnNo,
            warehouseId: t.destinationWarehouseId,
            productId: item.productId,
            userId: user.id,
            movementType: "Transfer In",
            transactionType: "Transfer",
            referenceType: "Transfer",
            referenceId: t.id,
            quantity: recQty,
            previousStock: currentStock,
            newStock,
            unitCost: pCost,
            totalValue: recQty * pCost,
            sourceWarehouseId: t.sourceWarehouseId,
            destWarehouseId: t.destinationWarehouseId,
            remarks: `Inbound Stock Transfer #${t.transferNo} from ${t.sourceWarehouse.name}`,
            notes: `Inbound Stock Transfer #${t.transferNo}`,
            status: "Completed",
          },
        });

        // 5. If damaged items reported, record Damage Stock Movement
        if (damQty > 0) {
          const dmgTxnNo = `TXN-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;
          await tx.inventoryTransaction.create({
            data: {
              transactionNo: dmgTxnNo,
              warehouseId: t.destinationWarehouseId,
              productId: item.productId,
              userId: user.id,
              movementType: "Damage",
              transactionType: "Damage",
              referenceType: "Transfer",
              referenceId: t.id,
              quantity: -damQty,
              previousStock: newStock,
              newStock: newStock - damQty,
              unitCost: pCost,
              totalValue: damQty * pCost,
              remarks: `Transit Damaged Goods from Transfer #${t.transferNo}`,
              notes: `Transit Damaged Goods`,
              status: "Completed",
            },
          });
        }
      }

      // Update Transfer Status
      const finalStatus = isPartial ? "Partially Received" : "Completed";

      const updated = await tx.stockTransfer.update({
        where: { id },
        data: {
          status: finalStatus,
          receivedById: user.id,
          receivedByName: user.name,
          receivedAt: new Date(),
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Received",
        description: `Received goods for transfer #${t.transferNo} at warehouse "${t.destinationWarehouse.name}" (Status: ${finalStatus})`,
        referenceId: t.id,
        tx,
      });

      return updated;
    });

    return NextResponse.json({
      success: true,
      message: `Stock Transfer #${t.transferNo} received and stock updated at destination warehouse.`,
      transfer: completedTransfer,
    });
  } catch (error: any) {
    console.error("POST /api/transfers/:id/receive error:", error);
    return NextResponse.json({ error: error?.message || "Failed to receive stock transfer" }, { status: 500 });
  }
}
