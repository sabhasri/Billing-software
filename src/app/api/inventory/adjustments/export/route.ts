import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const warehouse = searchParams.get("warehouse") || "All";
    const status = searchParams.get("status") || "All";
    const format = searchParams.get("format") || "csv";

    const where: any = {
      product: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { adjustmentNo: { contains: search, mode: "insensitive" } },
        { product: { name: { contains: search, mode: "insensitive" } } },
        { product: { sku: { contains: search, mode: "insensitive" } } },
      ];
    }

    if (warehouse !== "All") {
      where.OR = [
        { warehouseId: warehouse },
        { warehouse: { name: { equals: warehouse, mode: "insensitive" } } },
      ];
    }

    if (status !== "All") where.status = status;

    const adjustments = await prisma.inventoryAdjustment.findMany({
      where,
      include: {
        warehouse: { select: { name: true } },
        product: { select: { name: true, sku: true, unit: true } },
        requestedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const exportData = adjustments.map((adj) => ({
      AdjustmentNo: adj.adjustmentNo,
      Date: adj.createdAt.toISOString().replace("T", " ").substring(0, 19),
      SKU: adj.product.sku,
      Product: adj.product.name,
      Warehouse: adj.warehouse.name,
      AdjustmentType: adj.adjustmentType,
      Reason: adj.reason,
      OldQuantity: adj.oldQuantity,
      AdjustmentQuantity: adj.adjustmentQuantity,
      NewQuantity: adj.newQuantity,
      UnitCost: Number(adj.unitCost),
      TotalValue: Number(adj.totalValue),
      Status: adj.status,
      RequestedBy: adj.requestedBy?.name || adj.requestedByName || "Staff",
      ApprovedBy: adj.approvedBy?.name || adj.approvedByName || "—",
      Remarks: adj.remarks || "",
    }));

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Adjustment Exported",
        description: `Exported ${exportData.length} inventory adjustment records in ${format.toUpperCase()} format`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    if (format === "json") {
      return NextResponse.json(exportData);
    }

    const headers = [
      "AdjustmentNo",
      "Date",
      "SKU",
      "Product",
      "Warehouse",
      "AdjustmentType",
      "Reason",
      "OldQuantity",
      "AdjustmentQuantity",
      "NewQuantity",
      "UnitCost",
      "TotalValue",
      "Status",
      "RequestedBy",
      "ApprovedBy",
      "Remarks",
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
        "Content-Disposition": `attachment; filename=BillMaster_Inventory_Adjustments_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/inventory/adjustments/export error:", error);
    return NextResponse.json({ error: "Failed to export inventory adjustments" }, { status: 500 });
  }
}
