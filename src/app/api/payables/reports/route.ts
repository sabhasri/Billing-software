import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("payables.export");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "ap";
    const format = searchParams.get("format") || "json";

    const payables = await prisma.supplierPayable.findMany({
      where: { storeId: store.id },
      include: { supplier: { select: { name: true, phone: true } } },
      orderBy: [{ dueDate: "asc" }],
    });

    const reportData = payables.map((p) => ({
      BillNumber: p.billNumber,
      SupplierName: p.supplier.name,
      SupplierPhone: p.supplier.phone || "—",
      BillDate: p.billDate.toISOString().split("T")[0],
      DueDate: p.dueDate.toISOString().split("T")[0],
      CreditTerms: p.creditTerms,
      BillAmount: Number(p.billAmount),
      AmountPaid: Number(p.amountPaid),
      AmountOutstanding: Number(p.amountOutstanding),
      Status: p.status,
      LastPaymentDate: p.lastPaymentDate ? p.lastPaymentDate.toISOString().split("T")[0] : "—",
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
      "BillNumber",
      "SupplierName",
      "SupplierPhone",
      "BillDate",
      "DueDate",
      "CreditTerms",
      "BillAmount",
      "AmountPaid",
      "AmountOutstanding",
      "Status",
      "LastPaymentDate",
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
        "Content-Disposition": `attachment; filename=BillMaster_Accounts_Payable_${reportType.toUpperCase()}_Report_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/payables/reports error:", error);
    return NextResponse.json({ error: "Failed to generate Accounts Payable report" }, { status: 500 });
  }
}
