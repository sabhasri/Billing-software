import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "batch";
    const format = searchParams.get("format") || "json";

    const batches = await prisma.inventoryBatch.findMany({
      where: { product: { storeId: store.id } },
      include: {
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true } },
        supplier: { select: { name: true } },
      },
      orderBy: reportType === "fefo" ? [{ expiryDate: "asc" }] : reportType === "fifo" ? [{ receivedDate: "asc" }] : [{ createdAt: "desc" }],
    });

    const reportData = batches.map((b) => ({
      BatchNumber: b.batchNumber,
      LotNumber: b.lotNumber || "—",
      SerialNumber: b.serialNumber || "—",
      ProductName: b.product.name,
      SKU: b.product.sku,
      Warehouse: b.warehouse.name,
      Supplier: b.supplier ? b.supplier.name : "N/A",
      ReceivedQuantity: b.quantityReceived,
      AvailableQuantity: b.quantityAvailable,
      SoldQuantity: b.quantitySold,
      DamagedQuantity: b.quantityDamaged,
      UnitCost: Number(b.unitCost),
      SellingPrice: Number(b.sellingPrice),
      TotalValue: Number((b.quantityAvailable * Number(b.unitCost)).toFixed(2)),
      ManufacturingDate: b.manufacturingDate ? b.manufacturingDate.toISOString().split("T")[0] : "—",
      ExpiryDate: b.expiryDate ? b.expiryDate.toISOString().split("T")[0] : "—",
      Status: b.isRecalled ? "Recalled" : b.status,
      RecallReason: b.recallReason || "—",
    }));

    if (format === "json") {
      return NextResponse.json({
        reportType,
        generatedAt: new Date().toISOString(),
        totalBatches: reportData.length,
        data: reportData,
      });
    }

    const headers = [
      "BatchNumber",
      "LotNumber",
      "SerialNumber",
      "ProductName",
      "SKU",
      "Warehouse",
      "Supplier",
      "ReceivedQuantity",
      "AvailableQuantity",
      "SoldQuantity",
      "DamagedQuantity",
      "UnitCost",
      "SellingPrice",
      "TotalValue",
      "ManufacturingDate",
      "ExpiryDate",
      "Status",
      "RecallReason",
    ];

    const csvRows = [headers.join(",")];
    for (const row of reportData) {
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
        "Content-Disposition": `attachment; filename=BillMaster_Batch_${reportType.toUpperCase()}_Report_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/batches/reports error:", error);
    return NextResponse.json({ error: "Failed to generate batch report" }, { status: 500 });
  }
}
