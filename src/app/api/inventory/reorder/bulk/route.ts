import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { calculateStockStatus } from "@/lib/stockStatusEngine";

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("purchases.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json().catch(() => ({}));
    const productIds: string[] = Array.isArray(body.productIds) ? body.productIds : [];

    let products;
    if (productIds.length > 0) {
      products = await prisma.product.findMany({
        where: { id: { in: productIds }, storeId: store.id, status: { not: "Deleted" } },
        include: { preferredSupplier: true, warehouse: true },
      });
    } else {
      products = await prisma.product.findMany({
        where: { storeId: store.id, status: { not: "Deleted" } },
        include: { preferredSupplier: true, warehouse: true },
      });
    }

    const lowStockProducts = products.filter((p) => {
      const st = calculateStockStatus(
        p.openingStock,
        p.minStock || 10,
        p.reorderLevel || 10,
        p.maximumStock || 100
      );
      return st === "Low Stock" || st === "Critical Stock" || st === "Out of Stock";
    });

    if (lowStockProducts.length === 0) {
      return NextResponse.json({
        message: "No products currently require reordering.",
        createdCount: 0,
      });
    }

    // Group products by supplierId
    const supplierMap: Record<string, typeof lowStockProducts> = {};
    const unassignedProducts: typeof lowStockProducts = [];

    for (const p of lowStockProducts) {
      if (p.preferredSupplierId) {
        if (!supplierMap[p.preferredSupplierId]) supplierMap[p.preferredSupplierId] = [];
        supplierMap[p.preferredSupplierId].push(p);
      } else {
        unassignedProducts.push(p);
      }
    }

    const defaultWarehouse = await prisma.warehouse.findFirst({ where: { storeId: store.id, isDefault: true } }) || await prisma.warehouse.findFirst({ where: { storeId: store.id } });
    if (!defaultWarehouse) {
      return NextResponse.json({ error: "No warehouse configured for store" }, { status: 400 });
    }

    const createdDrafts: any[] = [];

    await prisma.$transaction(async (tx) => {
      for (const [supplierId, items] of Object.entries(supplierMap)) {
        const poNumber = `PO-BULK-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
        let subtotal = 0;
        let totalGst = 0;

        const targetWhId = items[0]?.warehouseId || defaultWarehouse.id;

        const poItemsData = items.map((p) => {
          const qty = Math.max(p.reorderQuantity || 50, (p.maximumStock || 100) - p.openingStock);
          const price = Number(p.purchasePrice) || 0;
          const gstRate = Number(p.gstRate || p.taxPercentage || 0);
          const itemSubtotal = qty * price;
          const itemGst = itemSubtotal * (gstRate / 100);
          const itemTotal = itemSubtotal + itemGst;

          subtotal += itemSubtotal;
          totalGst += itemGst;

          return {
            productId: p.id,
            quantity: qty,
            purchasePrice: price,
            gstRate,
            total: Number(itemTotal.toFixed(2)),
          };
        });

        const totalAmount = Number((subtotal + totalGst).toFixed(2));
        const halfGst = Number((totalGst / 2).toFixed(2));

        const po = await tx.purchaseOrder.create({
          data: {
            poNumber,
            supplierId,
            warehouseId: targetWhId,
            status: "Draft",
            subtotal: Number(subtotal.toFixed(2)),
            cgst: halfGst,
            sgst: halfGst,
            total: totalAmount,
            items: { create: poItemsData },
          },
        });

        for (const p of items) {
          await tx.product.update({
            where: { id: p.id },
            data: { lastReorderDate: new Date() },
          });
        }

        await createAuditLog({
          userId: user.id,
          module: "Purchases",
          action: "Purchase Draft Generated",
          description: `Bulk generated Purchase Order draft #${po.poNumber} for ${items.length} items`,
          referenceId: po.id,
          tx,
        });

        createdDrafts.push(po);
      }
    });

    return NextResponse.json({
      success: true,
      message: `Successfully generated ${createdDrafts.length} Purchase Order Drafts for ${lowStockProducts.length} low-stock items.`,
      createdCount: createdDrafts.length,
      unassignedCount: unassignedProducts.length,
      purchaseOrders: createdDrafts,
    });
  } catch (error: any) {
    console.error("POST /api/inventory/reorder/bulk error:", error);
    return NextResponse.json({ error: "Failed to execute bulk reorder" }, { status: 500 });
  }
}
