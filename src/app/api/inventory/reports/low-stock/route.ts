import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { calculateStockStatus } from "@/lib/stockStatusEngine";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") || "json";
    const status = searchParams.get("status") || "All";

    const products = await prisma.product.findMany({
      where: { storeId: store.id, status: { not: "Deleted" } },
      include: {
        category: { select: { name: true } },
        warehouse: { select: { name: true } },
        preferredSupplier: { select: { name: true, phone: true } },
      },
      orderBy: { openingStock: "asc" },
    });

    const reportItems = products
      .map((p) => {
        const computedStatus = calculateStockStatus(
          p.openingStock,
          p.minStock || 10,
          p.reorderLevel || 10,
          p.maximumStock || 100
        );
        const suggestedQty = Math.max(
          p.reorderQuantity || 50,
          (p.maximumStock || 100) - p.openingStock
        );

        return {
          SKU: p.sku,
          ProductName: p.name,
          Barcode: p.manufacturerBarcode || p.internalBarcode || p.barcode || p.sku,
          Category: p.category.name,
          Warehouse: p.warehouse ? p.warehouse.name : "Main Store",
          Supplier: p.preferredSupplier ? p.preferredSupplier.name : "Unassigned",
          CurrentStock: p.openingStock,
          MinStock: p.minStock,
          ReorderLevel: p.reorderLevel,
          MaxStock: p.maximumStock,
          StockStatus: computedStatus,
          SuggestedReorderQty: suggestedQty,
          UnitPrice: Number(p.purchasePrice),
          EstimatedOrderCost: Number((suggestedQty * Number(p.purchasePrice)).toFixed(2)),
        };
      })
      .filter((i) => (status === "All" ? i.StockStatus !== "In Stock" : i.StockStatus === status));

    if (format === "json") {
      return NextResponse.json({
        generatedAt: new Date().toISOString(),
        totalItems: reportItems.length,
        items: reportItems,
      });
    }

    const headers = [
      "SKU",
      "ProductName",
      "Barcode",
      "Category",
      "Warehouse",
      "Supplier",
      "CurrentStock",
      "MinStock",
      "ReorderLevel",
      "MaxStock",
      "StockStatus",
      "SuggestedReorderQty",
      "UnitPrice",
      "EstimatedOrderCost",
    ];

    const csvRows = [headers.join(",")];
    for (const row of reportItems) {
      const values = headers.map((h) => {
        const val = (row as any)[h];
        const str = val !== undefined && val !== null ? String(val) : "";
        return `"${str.replace(/"/g, '""')}"`;
      });
      csvRows.push(values.join(","));
    }

    return new NextResponse(csvRows.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=BillMaster_LowStock_Report_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/inventory/reports/low-stock error:", error);
    return NextResponse.json({ error: "Failed to generate low stock report" }, { status: 500 });
  }
}
