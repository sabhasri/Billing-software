import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const products = await prisma.product.findMany({
      where: { storeId: store.id, status: { not: "Deleted" } },
      include: {
        category: { select: { name: true } },
        warehouse: { select: { name: true } },
      },
    });

    let totalPurchaseValue = 0;
    let totalRetailValue = 0;
    let totalPotentialMargin = 0;

    const valuationList = products.map((p) => {
      const qty = p.openingStock;
      const cost = Number(p.purchasePrice);
      const price = Number(p.sellingPrice);

      const purchaseVal = qty * cost;
      const retailVal = qty * price;
      const margin = retailVal - purchaseVal;

      totalPurchaseValue += purchaseVal;
      totalRetailValue += retailVal;
      totalPotentialMargin += margin;

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        category: p.category ? p.category.name : "Uncategorized",
        warehouse: p.warehouse ? p.warehouse.name : "Main Store",
        currentStock: qty,
        unitCost: cost,
        unitPrice: price,
        purchaseValue: Number(purchaseVal.toFixed(2)),
        retailValue: Number(retailVal.toFixed(2)),
        potentialMargin: Number(margin.toFixed(2)),
        valuationMethod: p.valuationMethod || "FEFO",
      };
    });

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      summary: {
        totalProducts: products.length,
        totalPurchaseValue: Number(totalPurchaseValue.toFixed(2)),
        totalRetailValue: Number(totalRetailValue.toFixed(2)),
        totalPotentialMargin: Number(totalPotentialMargin.toFixed(2)),
      },
      data: valuationList,
    });
  } catch (error: any) {
    console.error("GET /api/reports/value error:", error);
    return NextResponse.json({ error: "Failed to generate valuation report" }, { status: 500 });
  }
}
