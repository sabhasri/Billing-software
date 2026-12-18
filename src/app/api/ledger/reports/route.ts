import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("ledger.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "general";
    const format = searchParams.get("format") || "json";

    const entries = await prisma.ledgerEntry.findMany({
      where: { storeId: store.id },
      include: {
        account: { select: { accountCode: true, accountName: true, accountType: true } },
        user: { select: { name: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    });

    const reportData = entries.map((e) => ({
      VoucherNumber: e.voucherNumber,
      VoucherType: e.voucherType,
      TransactionDate: e.transactionDate.toISOString().split("T")[0],
      AccountCode: e.accountCode,
      AccountName: e.accountName,
      AccountType: e.account.accountType,
      Debit: Number(e.debit),
      Credit: Number(e.credit),
      Balance: Number(e.balance),
      Description: e.description || "—",
      Status: e.status,
      User: e.user ? e.user.name : "System",
    }));

    if (format === "json") {
      return NextResponse.json({
        reportType,
        generatedAt: new Date().toISOString(),
        totalEntries: reportData.length,
        data: reportData,
      });
    }

    const headers = [
      "VoucherNumber",
      "VoucherType",
      "TransactionDate",
      "AccountCode",
      "AccountName",
      "AccountType",
      "Debit",
      "Credit",
      "Balance",
      "Description",
      "Status",
      "User",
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
        "Content-Disposition": `attachment; filename=BillMaster_GL_${reportType.toUpperCase()}_Report_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/ledger/reports error:", error);
    return NextResponse.json({ error: "Failed to generate General Ledger report" }, { status: 500 });
  }
}
