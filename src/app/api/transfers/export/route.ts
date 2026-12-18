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
    const sourceWarehouse = searchParams.get("sourceWarehouse") || "All";
    const destinationWarehouse = searchParams.get("destinationWarehouse") || "All";
    const status = searchParams.get("status") || "All";
    const format = searchParams.get("format") || "csv";

    const where: any = {
      sourceWarehouse: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { transferNo: { contains: search, mode: "insensitive" } },
        { remarks: { contains: search, mode: "insensitive" } },
      ];
    }

    if (sourceWarehouse !== "All") {
      where.OR = [
        { sourceWarehouseId: sourceWarehouse },
        { sourceWarehouse: { name: { equals: sourceWarehouse, mode: "insensitive" } } },
      ];
    }

    if (destinationWarehouse !== "All") {
      where.OR = [
        { destinationWarehouseId: destinationWarehouse },
        { destinationWarehouse: { name: { equals: destinationWarehouse, mode: "insensitive" } } },
      ];
    }

    if (status !== "All") where.status = status;

    const transfers = await prisma.stockTransfer.findMany({
      where,
      include: {
        sourceWarehouse: { select: { name: true } },
        destinationWarehouse: { select: { name: true } },
        requestedBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        receivedBy: { select: { name: true } },
        items: {
          include: { product: { select: { name: true, sku: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const exportData = transfers.map((t) => {
      const prodNames = t.items.map((i) => i.product.name).join("; ");
      const totalReq = t.items.reduce((sum, i) => sum + i.requestedQuantity, 0);
      const totalRec = t.items.reduce((sum, i) => sum + i.receivedQuantity, 0);

      return {
        TransferNo: t.transferNo,
        Date: t.createdAt.toISOString().replace("T", " ").substring(0, 19),
        SourceWarehouse: t.sourceWarehouse.name,
        DestinationWarehouse: t.destinationWarehouse.name,
        Priority: t.priority,
        Status: t.status,
        Products: prodNames,
        TotalItemsCount: t.items.length,
        TotalRequestedQty: totalReq,
        TotalReceivedQty: totalRec,
        RequestedBy: t.requestedBy?.name || t.requestedByName || "Staff",
        ApprovedBy: t.approvedBy?.name || t.approvedByName || "—",
        ReceivedBy: t.receivedBy?.name || t.receivedByName || "—",
        Remarks: t.remarks || "",
      };
    });

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Transfer Exported",
        description: `Exported ${exportData.length} stock transfer records in ${format.toUpperCase()} format`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    if (format === "json") {
      return NextResponse.json(exportData);
    }

    const headers = [
      "TransferNo",
      "Date",
      "SourceWarehouse",
      "DestinationWarehouse",
      "Priority",
      "Status",
      "Products",
      "TotalItemsCount",
      "TotalRequestedQty",
      "TotalReceivedQty",
      "RequestedBy",
      "ApprovedBy",
      "ReceivedBy",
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
        "Content-Disposition": `attachment; filename=BillMaster_Stock_Transfers_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/transfers/export error:", error);
    return NextResponse.json({ error: "Failed to export stock transfers" }, { status: 500 });
  }
}
