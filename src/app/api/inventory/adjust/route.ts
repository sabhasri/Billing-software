import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

const adjustSchema = z.object({
  productId: z.string(),
  warehouseId: z.string().optional().nullable(),
  type: z.enum(["add", "reduce"]),
  quantity: z.number().int().positive("Quantity must be positive"),
  reason: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = adjustSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { productId, warehouseId, type, quantity, reason } = validation.data;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store;

    // Get warehouse
    let wh: any;
    if (warehouseId) {
      wh = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
    } else {
      wh = await prisma.warehouse.findFirst({ where: { storeId: store.id, isDefault: true } });
      if (!wh) wh = await prisma.warehouse.findFirst({ where: { storeId: store.id } });
    }
    if (!wh) return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });

    // Get or create inventory record
    let inv = await prisma.inventory.findFirst({
      where: { warehouseId: wh.id, productId },
    });

    if (!inv) {
      inv = await prisma.inventory.create({
        data: { warehouseId: wh.id, productId, currentStock: 0 },
      });
    }

    const delta = type === "add" ? quantity : -quantity;
    const newStock = inv.currentStock + delta;

    if (newStock < 0) {
      return NextResponse.json(
        { error: `Insufficient stock. Current: ${inv.currentStock}, Reduce by: ${quantity}` },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.inventory.update({
        where: { id: inv.id },
        data: { currentStock: newStock },
      });

      const product = await tx.product.findUnique({ where: { id: productId } });
      const prodName = product ? product.name : "Product";
      const unitCost = product ? Number(product.purchasePrice) : 0;
      const totalValue = Math.abs(delta * unitCost);
      const transactionNo = `TXN-${Date.now().toString().slice(-8)}-${Math.floor(1000 + Math.random() * 9000)}`;

      const mType = type === "add" ? "Adjustment Increase" : "Adjustment Decrease";

      await tx.inventoryTransaction.create({
        data: {
          transactionNo,
          warehouseId: wh.id,
          productId,
          transactionType: "Adjustment",
          movementType: mType,
          referenceType: "Adjustment",
          quantity: delta,
          previousStock: inv.currentStock,
          newStock,
          unitCost,
          totalValue,
          userId: user.id,
          remarks: reason || `Manual ${type} adjustment`,
          notes: reason || `Manual ${type} adjustment`,
          status: "Completed",
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: type === "add" ? "Stock In" : "Stock Out",
        description: `${type === "add" ? "Added" : "Reduced"} ${quantity} units ${type === "add" ? "to" : "from"} product "${prodName}" in warehouse "${wh.name}"`,
        referenceId: productId,
        tx,
      });
    });

    return NextResponse.json({
      message: `Stock ${type === "add" ? "added" : "reduced"} successfully`,
      productId,
      warehouseId: wh.id,
      previousStock: inv.currentStock,
      newStock,
      adjustment: delta,
    });
  } catch (error: any) {
    console.error("POST Inventory Adjust error:", error);
    return NextResponse.json({ error: "Failed to adjust inventory" }, { status: 500 });
  }
}
