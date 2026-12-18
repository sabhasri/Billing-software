import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.export");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "ar";
    const format = searchParams.get("format") || "json";

    const receivables = await prisma.customerReceivable.findMany({
      where: { storeId: store.id },
      include: { customer: { select: { name: true, phone: true } } },
      orderBy: [{ dueDate: "asc" }],
    });

    const reportData = receivables.map((r) => ({
      InvoiceNumber: r.invoiceNumber,
      CustomerName: r.customer.name,
      CustomerPhone: r.customer.phone || "—",
      InvoiceDate: r.invoiceDate.toISOString().split("T")[0],
      DueDate: r.dueDate.toISOString().split("T")[0],
      CreditTerms: r.creditTerms,
      InvoiceAmount: Number(r.invoiceAmount),
      AmountPaid: Number(r.amountPaid),
      AmountOutstanding: Number(r.amountOutstanding),
      Status: r.status,
      CollectionStatus: r.collectionStatus,
      LastReminderDate: r.lastReminderDate ? r.lastReminderDate.toISOString().split("T")[0] : "—",
    }));

    if (format === "json") {
      return NextResponse.json({
        reportType,
        generatedAt: new Date().toISOString(),
        totalCount: reportData.length,
        data: reportData,
      });
    }

    const headers = [
      "InvoiceNumber",
      "CustomerName",
      "CustomerPhone",
      "InvoiceDate",
      "DueDate",
      "CreditTerms",
      "InvoiceAmount",
      "AmountPaid",
      "AmountOutstanding",
      "Status",
      "CollectionStatus",
      "LastReminderDate",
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
        "Content-Disposition": `attachment; filename=BillMaster_Accounts_Receivable_${reportType.toUpperCase()}_Report_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/receivables/reports error:", error);
    return NextResponse.json({ error: "Failed to generate Accounts Receivable report" }, { status: 500 });
  }
}
