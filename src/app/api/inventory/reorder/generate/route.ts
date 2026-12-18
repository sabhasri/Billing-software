import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const reorderSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  supplierId: z.string().optional().nullable(),
  quantity: z.number().int().positive("Quantity must be greater than zero"),
  warehouseId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("purchases.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = reorderSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { productId, supplierId, quantity, warehouseId } = validation.data;

    const product = await prisma.product.findUnique({
      where: { id: productId },
      include: { preferredSupplier: true, warehouse: true },
    });

    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    const targetSupplierId = supplierId || product.preferredSupplierId;
    if (!targetSupplierId) {
      return NextResponse.json(
        { error: `Preferred supplier is not configured for "${product.name}". Please select a supplier.` },
        { status: 400 }
      );
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: targetSupplierId } });
    if (!supplier) return NextResponse.json({ error: "Supplier not found" }, { status: 404 });

    let whId = warehouseId || product.warehouseId;
    if (!whId) {
      const defaultWh = await prisma.warehouse.findFirst({ where: { storeId: store.id, isDefault: true } });
      const fallbackWh = defaultWh || (await prisma.warehouse.findFirst({ where: { storeId: store.id } }));
      whId = fallbackWh ? fallbackWh.id : null;
    }
    if (!whId) {
      return NextResponse.json({ error: "Warehouse location required to generate PO draft" }, { status: 400 });
    }

    const poNumber = `PO-DRAFT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const unitPrice = Number(product.purchasePrice) || 0;
    const gstRate = Number(product.gstRate || product.taxPercentage || 0);
    const subtotal = Number((quantity * unitPrice).toFixed(2));
    const gstTotal = Number((subtotal * (gstRate / 100)).toFixed(2));
    const totalAmount = Number((subtotal + gstTotal).toFixed(2));

    const draftPO = await prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.create({
        data: {
          poNumber,
          supplierId: targetSupplierId,
          warehouseId: whId,
          status: "Draft",
          subtotal,
          cgst: Number((gstTotal / 2).toFixed(2)),
          sgst: Number((gstTotal / 2).toFixed(2)),
          total: totalAmount,
          items: {
            create: [
              {
                productId: product.id,
                quantity,
                purchasePrice: unitPrice,
                gstRate,
                total: totalAmount,
              },
            ],
          },
        },
        include: { items: true },
      });

      await tx.product.update({
        where: { id: product.id },
        data: { lastReorderDate: new Date() },
      });

      await createAuditLog({
        userId: user.id,
        module: "Purchases",
        action: "Purchase Draft Generated",
        description: `Generated Purchase Order draft #${po.poNumber} for "${product.name}" (Qty: ${quantity}, Supplier: ${supplier.name})`,
        referenceId: po.id,
        tx,
      });

      return po;
    });

    return NextResponse.json({
      success: true,
      message: `Purchase Order Draft #${draftPO.poNumber} created successfully.`,
      purchaseOrder: draftPO,
    });
  } catch (error: any) {
    console.error("POST /api/inventory/reorder/generate error:", error);
    return NextResponse.json({ error: "Failed to generate Purchase Order draft" }, { status: 500 });
  }
}
