import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { PayrollEngine } from "@/lib/payroll/PayrollEngine";
import { z } from "zod";

const markPaidSchema = z.object({
  paymentMode: z.enum(["Cash", "Bank"]),
  paymentReference: z.string().optional().nullable(),
});

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const denied = await requirePermission("payroll.view");
    if (denied) return denied;

    const { id } = await params;

    const p = await prisma.payslip.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true, email: true, phone: true } },
        payrollRun: { select: { id: true, month: true, year: true, status: true } },
        salaryStructure: { select: { id: true, effectiveFrom: true } },
      },
    });

    if (!p) return NextResponse.json({ error: "Payslip not found" }, { status: 404 });

    return NextResponse.json({
      id: p.id,
      payrollRun: p.payrollRun,
      employeeCode: p.user?.employeeCode || `EMP-${p.userId.substring(0, 4).toUpperCase()}`,
      employeeName: p.user?.name || "Unknown Employee",
      department: p.user?.department || "Sales",
      designation: p.user?.designation || "Executive",
      email: p.user?.email || "",
      phone: p.user?.phone || "",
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
    });
  } catch (error: any) {
    console.error("GET /api/payroll/payslips/[id] error:", error);
    return NextResponse.json({ error: "Failed to fetch payslip" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const denied = await requirePermission("payroll.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const validation = markPaidSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Invalid payment details";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const { paymentMode, paymentReference } = validation.data;

    const payslip = await PayrollEngine.markPayslipPaid(id, paymentMode, paymentReference || undefined, user.id);

    return NextResponse.json({
      success: true,
      message: `Salary marked as paid via ${paymentMode}.`,
      payslip,
    });
  } catch (error: any) {
    console.error("PUT /api/payroll/payslips/[id] error:", error);
    return NextResponse.json({ error: error.message || "Failed to mark payslip as paid" }, { status: 400 });
  }
}
