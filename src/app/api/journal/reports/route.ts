import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.export");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "register";
    const format = searchParams.get("format") || "json";

    const journals = await prisma.journalEntry.findMany({
      where: { storeId: store.id },
      include: {
        creator: { select: { name: true } },
        approver: { select: { name: true } },
        lines: true,
      },
      orderBy: [{ journalDate: "desc" }, { createdAt: "desc" }],
    });

    const reportData = journals.map((j) => ({
      JournalNumber: j.journalNumber,
      JournalType: j.journalType,
      JournalDate: j.journalDate.toISOString().split("T")[0],
      ReferenceNumber: j.referenceNumber || "—",
      Description: j.description || "—",
      Status: j.status,
      TotalDebit: Number(j.totalDebit),
      TotalCredit: Number(j.totalCredit),
      LineCount: j.lines.length,
      CreatedBy: j.creator ? j.creator.name : "System",
      ApprovedBy: j.approver ? j.approver.name : "—",
      ApprovedAt: j.approvedAt ? j.approvedAt.toISOString().split("T")[0] : "—",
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
      "JournalNumber",
      "JournalType",
      "JournalDate",
      "ReferenceNumber",
      "Description",
      "Status",
      "TotalDebit",
      "TotalCredit",
      "LineCount",
      "CreatedBy",
      "ApprovedBy",
      "ApprovedAt",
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
        "Content-Disposition": `attachment; filename=BillMaster_Journal_${reportType.toUpperCase()}_Report_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("GET /api/journal/reports error:", error);
    return NextResponse.json({ error: "Failed to generate journal report" }, { status: 500 });
  }
}
