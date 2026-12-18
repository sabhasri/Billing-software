import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const { reportName, format, data } = body;

    if (!Array.isArray(data) || data.length === 0) {
      return NextResponse.json({ error: "No report data provided for export" }, { status: 400 });
    }

    const headers = Object.keys(data[0]);
    const csvRows = [headers.join(",")];

    for (const item of data) {
      const values = headers.map((h) => {
        const val = item[h];
        const str = val !== undefined && val !== null ? String(val) : "";
        return `"${str.replace(/"/g, '""')}"`;
      });
      csvRows.push(values.join(","));
    }

    await createAuditLog({
      userId: user.id,
      module: "Reports",
      action: "Report Exported",
      description: `Exported report "${reportName || "Inventory Report"}" in ${format || "CSV"} format`,
    });

    return new NextResponse(csvRows.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename=BillMaster_${(reportName || "Report").replace(/\s+/g, "_")}_${new Date().toISOString().split("T")[0]}.csv`,
      },
    });
  } catch (error: any) {
    console.error("POST /api/reports/export error:", error);
    return NextResponse.json({ error: "Failed to export report" }, { status: 500 });
  }
}
