import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const scheduleSchema = z.object({
  reportName: z.string().min(1, "Report name is required"),
  reportType: z.string().min(1, "Report type is required"),
  frequency: z.enum(["Daily", "Weekly", "Monthly", "Quarterly", "Yearly"]),
  format: z.enum(["PDF", "Excel", "CSV"]).default("PDF"),
  recipients: z.string().min(1, "Recipients email list is required"),
  filters: z.record(z.string(), z.any()).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const scheduled = await prisma.scheduledReport.findMany({
      where: { storeId: store.id, status: { not: "Deleted" } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(scheduled);
  } catch (error: any) {
    console.error("GET /api/reports/schedule error:", error);
    return NextResponse.json({ error: "Failed to fetch scheduled reports" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = scheduleSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const nextRun = new Date();
    if (data.frequency === "Daily") nextRun.setDate(nextRun.getDate() + 1);
    else if (data.frequency === "Weekly") nextRun.setDate(nextRun.getDate() + 7);
    else if (data.frequency === "Monthly") nextRun.setMonth(nextRun.getMonth() + 1);
    else if (data.frequency === "Quarterly") nextRun.setMonth(nextRun.getMonth() + 3);
    else if (data.frequency === "Yearly") nextRun.setFullYear(nextRun.getFullYear() + 1);

    const created = await prisma.$transaction(async (tx) => {
      const rep = await tx.scheduledReport.create({
        data: {
          storeId: store.id,
          reportName: data.reportName.trim(),
          reportType: data.reportType,
          frequency: data.frequency,
          format: data.format,
          recipients: data.recipients.trim(),
          filters: data.filters ? JSON.stringify(data.filters) : null,
          nextRunAt: nextRun,
          status: "Active",
          createdBy: user.id,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Reports",
        action: "Scheduled Report Created",
        description: `Scheduled "${data.reportName}" (${data.frequency}, Recipient: ${data.recipients})`,
        referenceId: rep.id,
        tx,
      });

      return rep;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/reports/schedule error:", error);
    return NextResponse.json({ error: "Failed to schedule report" }, { status: 500 });
  }
}
