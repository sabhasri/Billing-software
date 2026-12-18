import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.export");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "register";
    const format = searchParams.get("format") || "json";

    const expenses = await prisma.expense.findMany({
      where: { storeId: store.id },
      include: {
        category: { select: { name: true } },
        creator: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const reportData = expenses.map((e) => ({
      ExpenseNumber: e.expenseNumber,
      ExpenseDate: e.expenseDate.toISOString().split("T")[0],
      CategoryName: e.category.name,
      PaymentMethod: e.paymentMethod,
      Amount: Number(e.amount),
      TaxAmount: Number(e.taxAmount),
      TotalAmount: Number(e.totalAmount),
      Status: e.status,
      Description: e.description || "—",
      InvoiceNumber: e.invoiceNumber || "—",
      CreatedBy: e.creator.name,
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
      "ExpenseNumber",
      "ExpenseDate",
      "CategoryName",
      "PaymentMethod",
      "Amount",
      "TaxAmount",
      "TotalAmount",
      "Status",
      "Description",
      "InvoiceNumber",
      "CreatedBy",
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
        "Content-Disposition": `attachment; filename=BillMaster_Expense_Register_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/expenses/reports error:", error);
    return NextResponse.json({ error: "Failed to generate expense report" }, { status: 500 });
  }
}
