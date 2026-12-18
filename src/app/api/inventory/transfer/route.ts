import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const transferSchema = z.object({
  productId: z.string(),
  sourceWarehouseId: z.string(),
  destWarehouseId: z.string(),
  quantity: z.number().int().positive("Quantity must be positive"),
  notes: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = transferSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { productId, sourceWarehouseId, destWarehouseId, quantity, notes } = validation.data;

    if (sourceWarehouseId === destWarehouseId) {
      return NextResponse.json(
        { error: "Source and destination warehouses must be different" },
        { status: 400 }
      );
    }

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    // Check source stock
    const sourceInv = await prisma.inventory.findFirst({
      where: { warehouseId: sourceWarehouseId, productId },
    });

    if (!sourceInv || sourceInv.currentStock < quantity) {
      return NextResponse.json(
        { error: `Insufficient stock at source. Available: ${sourceInv?.currentStock || 0}` },
        { status: 400 }
      );
    }

    // Get or create dest inventory
    let destInv = await prisma.inventory.findFirst({
      where: { warehouseId: destWarehouseId, productId },
    });

    await prisma.$transaction(async (tx) => {
      // Reduce from source
      await tx.inventory.update({
        where: { id: sourceInv.id },
        data: { currentStock: { decrement: quantity } },
      });

      // Add to destination
      if (destInv) {
        await tx.inventory.update({
          where: { id: destInv.id },
          data: { currentStock: { increment: quantity } },
        });
      } else {
        await tx.inventory.create({
          data: { warehouseId: destWarehouseId, productId, currentStock: quantity },
        });
      }

      // Log transfer transaction
      await tx.inventoryTransaction.create({
        data: {
          warehouseId: sourceWarehouseId,
          productId,
          transactionType: "Transfer",
          quantity: -quantity,
          sourceWarehouseId,
          destWarehouseId,
          userId: user.id,
          notes: notes || `Transfer to warehouse`,
        },
      });

      const [product, srcWh, dstWh] = await Promise.all([
        tx.product.findUnique({ where: { id: productId } }),
        tx.warehouse.findUnique({ where: { id: sourceWarehouseId } }),
        tx.warehouse.findUnique({ where: { id: destWarehouseId } }),
      ]);

      const prodName = product ? product.name : "Product";
      const srcName = srcWh ? srcWh.name : "Source";
      const dstName = dstWh ? dstWh.name : "Destination";

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer",
        description: `Transferred ${quantity} units of product "${prodName}" from warehouse "${srcName}" to "${dstName}"`,
        referenceId: productId,
        tx,
      });
    });

    return NextResponse.json({
      message: "Stock transferred successfully",
      productId,
      sourceWarehouseId,
      destWarehouseId,
      quantity,
      sourceNewStock: sourceInv.currentStock - quantity,
    });
  } catch (error: any) {
    console.error("POST Inventory Transfer error:", error);
    return NextResponse.json({ error: "Failed to transfer stock" }, { status: 500 });
  }
}
