import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("products.export");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store;

    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") || "csv";

    const dbProducts = await prisma.product.findMany({
      where: {
        storeId: store.id,
        status: { not: "Deleted" },
      },
      include: {
        category: true,
        warehouse: true,
        inventory: {
          include: { warehouse: true },
        },
      },
      orderBy: { name: "asc" },
    });

    const exportData = dbProducts.map((p) => {
      const currentStock = p.inventory.reduce((sum, inv) => sum + inv.currentStock, 0);
      const availableStock = Math.max(0, currentStock - (p.reservedStock || 0));
      const primaryWh = p.warehouse?.name || p.inventory[0]?.warehouse?.name || "Main Store";

      return {
        SKU: p.sku,
        Barcode: p.barcode || "",
        Name: p.name,
        Category: p.category.name,
        Warehouse: primaryWh,
        Brand: p.brand || "Generic",
        Unit: p.unit,
        PurchasePrice: Number(p.purchasePrice),
        SellingPrice: Number(p.sellingPrice),
        MRP: p.mrp ? Number(p.mrp) : "",
        TaxPercentage: Number(p.taxPercentage || 0),
        CurrentStock: currentStock,
        AvailableStock: availableStock,
        Status: p.status,
        CreatedAt: p.createdAt.toISOString().split("T")[0],
      };
    });

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Products",
        action: "Export Product",
        description: `Exported ${exportData.length} products in ${format.toUpperCase()} format`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    if (format === "json") {
      return NextResponse.json(exportData);
    }

    // Convert to CSV
    const headers = [
      "SKU",
      "Barcode",
      "Name",
      "Category",
      "Warehouse",
      "Brand",
      "Unit",
      "PurchasePrice",
      "SellingPrice",
      "MRP",
      "TaxPercentage",
      "CurrentStock",
      "AvailableStock",
      "Status",
      "CreatedAt",
    ];

    const csvRows = [headers.join(",")];
    for (const row of exportData) {
      const values = headers.map((header) => {
        const val = (row as any)[header];
        const str = val !== undefined && val !== null ? String(val) : "";
        return `"${str.replace(/"/g, '""')}"`;
      });
      csvRows.push(values.join(","));
    }

    const csvString = csvRows.join("\n");
    return new NextResponse(csvString, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=BillMaster_Products_Export_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/products/export error:", error);
    return NextResponse.json({ error: "Failed to export products" }, { status: 500 });
  }
}
