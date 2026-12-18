import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const denied = await requirePermission("payroll.view");
    if (denied) return denied;

    const { id } = await params;

    const run = await prisma.payrollRun.findUnique({
      where: { id },
      include: {
        processedBy: { select: { id: true, name: true } },
        payslips: {
          include: {
            user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true } },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!run) return NextResponse.json({ error: "Payroll run not found" }, { status: 404 });

    return NextResponse.json({
      id: run.id,
      month: run.month,
      year: run.year,
      status: run.status,
      totalGross: Number(run.totalGross),
      totalDeductions: Number(run.totalDeductions),
      totalNet: Number(run.totalNet),
      processedByName: run.processedBy?.name || null,
      processedAt: run.processedAt,
      finalizedAt: run.finalizedAt,
      createdAt: run.createdAt,
      payslips: run.payslips.map((p) => ({
        id: p.id,
        userId: p.userId,
        employeeCode: p.user?.employeeCode || `EMP-${p.userId.substring(0, 4).toUpperCase()}`,
        employeeName: p.user?.name || "Unknown Employee",
        department: p.user?.department || "Sales",
        designation: p.user?.designation || "Executive",
        daysInMonth: p.daysInMonth,
        daysPresent: p.daysPresent,
        daysAbsent: p.daysAbsent,
        paidLeaveDays: p.paidLeaveDays,
        basicSalary: Number(p.basicSalary),
        hra: Number(p.hra),
        allowances: Number(p.allowances),
        otherEarnings: Number(p.otherEarnings),
        grossEarnings: Number(p.grossEarnings),
        pfDeduction: Number(p.pfDeduction),
        esiDeduction: Number(p.esiDeduction),
        professionalTax: Number(p.professionalTax),
        tdsDeduction: Number(p.tdsDeduction),
        lopDeduction: Number(p.lopDeduction),
        otherDeductions: Number(p.otherDeductions),
        totalDeductions: Number(p.totalDeductions),
        netSalary: Number(p.netSalary),
        status: p.status,
        paymentMode: p.paymentMode,
        paymentReference: p.paymentReference,
        paidAt: p.paidAt,
      })),
    });
  } catch (error: any) {
    console.error("GET /api/payroll/runs/[id] error:", error);
    return NextResponse.json({ error: "Failed to fetch payroll run" }, { status: 500 });
  }
}
