import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("banks.export");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "bankbook";
    const format = searchParams.get("format") || "json";

    const transfers = await prisma.bankTransfer.findMany({
      where: { storeId: store.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    const reportData = transfers.map((t) => ({
      TransferNumber: t.transferNumber,
      FromAccountType: t.fromAccountType,
      ToAccountType: t.toAccountType,
      Amount: Number(t.amount),
      Status: t.status,
      ReferenceNumber: t.referenceNumber || "—",
      TransferDate: t.transferDate.toISOString().split("T")[0],
      CreatedBy: t.user.name,
    }));

    if (format === "json") {
      return NextResponse.json({
        reportType,
        generatedAt: new Date().toISOString(),
        totalCount: reportData.length,
        data: reportData,
      });
    }

    const headers = ["TransferNumber", "FromAccountType", "ToAccountType", "Amount", "Status", "ReferenceNumber", "TransferDate", "CreatedBy"];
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
        "Content-Disposition": `attachment; filename=BillMaster_Bank_Transfer_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/bank/reports error:", error);
    return NextResponse.json({ error: "Failed to generate bank report" }, { status: 500 });
  }
}
