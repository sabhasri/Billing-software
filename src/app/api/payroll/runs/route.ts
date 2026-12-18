import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { PayrollEngine } from "@/lib/payroll/PayrollEngine";
import { z } from "zod";

const runPayrollSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("payroll.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "All";
    const yearFilter = searchParams.get("year");

    const where: any = { storeId: store.id };
    if (status !== "All") where.status = status;
    if (yearFilter) where.year = parseInt(yearFilter, 10);

    const runs = await prisma.payrollRun.findMany({
      where,
      include: {
        processedBy: { select: { id: true, name: true } },
        _count: { select: { payslips: true } },
      },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    });

    return NextResponse.json({
      runs: runs.map((r) => ({
        id: r.id,
        month: r.month,
        year: r.year,
        status: r.status,
        totalGross: Number(r.totalGross),
        totalDeductions: Number(r.totalDeductions),
        totalNet: Number(r.totalNet),
        payslipCount: r._count.payslips,
        processedByName: r.processedBy?.name || null,
        processedAt: r.processedAt,
        finalizedAt: r.finalizedAt,
        createdAt: r.createdAt,
      })),
    });
  } catch (error: any) {
    console.error("GET /api/payroll/runs error:", error);
    return NextResponse.json({ error: "Failed to fetch payroll runs" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("payroll.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = runPayrollSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Invalid month/year";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const { month, year } = validation.data;

    const result = await PayrollEngine.runPayroll(store.id, user.id, month, year);

    return NextResponse.json(
      {
        success: true,
        message: `Generated ${result.payslipsCreated} draft payslip(s) for ${month}/${year}.${
          result.skippedEmployees.length ? ` ${result.skippedEmployees.length} employee(s) skipped.` : ""
        }`,
        payrollRun: result.payrollRun,
        payslipsCreated: result.payslipsCreated,
        skippedEmployees: result.skippedEmployees,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST /api/payroll/runs error:", error);
    return NextResponse.json({ error: error.message || "Failed to run payroll" }, { status: 400 });
  }
}
