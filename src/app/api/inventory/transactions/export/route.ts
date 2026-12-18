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
    const movementType = searchParams.get("movementType") || "All";
    const format = searchParams.get("format") || "csv";

    const where: any = {
      product: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { transactionNo: { contains: search, mode: "insensitive" } },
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

    if (movementType !== "All") {
      where.OR = [
        { movementType: movementType },
        { transactionType: movementType },
      ];
    }

    const transactions = await prisma.inventoryTransaction.findMany({
      where,
      include: {
        warehouse: { select: { name: true } },
        product: { select: { name: true, sku: true, barcode: true, unit: true, purchasePrice: true } },
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const exportData = transactions.map((t) => {
      const transactionNo = t.transactionNo || `TXN-LEGACY-${t.id.substring(0, 6).toUpperCase()}`;
      const unitCost = Number(t.unitCost) || Number(t.product.purchasePrice) || 0;
      const totalValue = Number(t.totalValue) || Math.abs(t.quantity * unitCost);

      return {
        TransactionNo: transactionNo,
        Date: t.createdAt.toISOString().replace("T", " ").substring(0, 19),
        SKU: t.product.sku,
        Barcode: t.product.barcode || "",
        Product: t.product.name,
        Warehouse: t.warehouse.name,
        MovementType: t.movementType || t.transactionType,
        ReferenceType: t.referenceType || "Manual",
        PreviousStock: t.previousStock,
        Quantity: t.quantity,
        NewStock: t.newStock || t.previousStock + t.quantity,
        UnitCost: unitCost,
        TotalValue: totalValue,
        Status: t.status || "Completed",
        CreatedBy: t.user.name,
        Remarks: t.remarks || t.notes || "",
      };
    });

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Movement Exported",
        description: `Exported ${exportData.length} stock movement records in ${format.toUpperCase()} format`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    if (format === "json") {
      return NextResponse.json(exportData);
    }

    const headers = [
      "TransactionNo",
      "Date",
      "SKU",
      "Barcode",
      "Product",
      "Warehouse",
      "MovementType",
      "ReferenceType",
      "PreviousStock",
      "Quantity",
      "NewStock",
      "UnitCost",
      "TotalValue",
      "Status",
      "CreatedBy",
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
        "Content-Disposition": `attachment; filename=BillMaster_Stock_Movements_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/inventory/transactions/export error:", error);
    return NextResponse.json({ error: "Failed to export stock movements" }, { status: 500 });
  }
}
