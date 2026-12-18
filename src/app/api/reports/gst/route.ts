import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.financial");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const returnType = searchParams.get("type") || "gstr1";
    const format = searchParams.get("format") || "json";

    const sales = await prisma.sale.findMany({
      where: { storeId: store.id },
      include: { customer: { select: { name: true, gstNumber: true } } },
      orderBy: { createdAt: "desc" },
    });

    const reportData = sales.map((s) => ({
      InvoiceNumber: s.invoiceNumber,
      InvoiceDate: s.createdAt.toISOString().split("T")[0],
      CustomerName: s.customer?.name || "Cash Customer",
      CustomerGSTIN: s.customer?.gstNumber || "URP",
      TaxableValue: Number(s.subtotal),
      CGST: Number(s.cgst),
      SGST: Number(s.sgst),
      IGST: 0,
      TotalInvoiceValue: Number(s.total),
    }));

    if (format === "json") {
      return NextResponse.json({
        returnType,
        generatedAt: new Date().toISOString(),
        totalInvoices: reportData.length,
        data: reportData,
      });
    }

    const headers = [
      "InvoiceNumber",
      "InvoiceDate",
      "CustomerName",
      "CustomerGSTIN",
      "TaxableValue",
      "CGST",
      "SGST",
      "IGST",
      "TotalInvoiceValue",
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
        "Content-Disposition": `attachment; filename=BillMaster_GST_${returnType.toUpperCase()}_Return_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/reports/gst error:", error);
    return NextResponse.json({ error: "Failed to generate GST return report" }, { status: 500 });
  }
}
