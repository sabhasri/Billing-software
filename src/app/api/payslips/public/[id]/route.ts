import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PayslipDeliveryService } from "@/lib/services/PayslipDeliveryService";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    const payslip = await prisma.payslip.findUnique({
      where: { id },
      include: {
        store: { select: { name: true, address: true, phone: true, email: true, gstNumber: true, logo: true } },
        payrollRun: { select: { month: true, year: true, status: true } },
        user: { select: { name: true, employeeCode: true, department: true, designation: true } },
      },
    });

    if (!payslip) {
      return NextResponse.json({ error: "Payslip not found." }, { status: 404 });
    }

    // Token Validation to prevent IDOR / enumeration
    if (!token || !PayslipDeliveryService.verifySecureToken(payslip.id, token)) {
      return NextResponse.json(
        { error: "Unauthorized access. Invalid or expired payslip link." },
        { status: 401 }
      );
    }

    if (payslip.status === "Draft") {
      return NextResponse.json({ error: "This payslip has not been finalized yet." }, { status: 403 });
    }

    return NextResponse.json({
      id: payslip.id,
      month: payslip.payrollRun.month,
      year: payslip.payrollRun.year,
      status: payslip.status,
      store: {
        name: payslip.store.name,
        address: payslip.store.address,
        phone: payslip.store.phone,
        email: payslip.store.email,
        gstNumber: payslip.store.gstNumber,
      },
      employee: {
        name: payslip.user.name,
        employeeCode: payslip.user.employeeCode || "",
        department: payslip.user.department || "",
        designation: payslip.user.designation || "",
      },
      daysInMonth: payslip.daysInMonth,
      daysPresent: payslip.daysPresent,
      daysAbsent: payslip.daysAbsent,
      paidLeaveDays: payslip.paidLeaveDays,
      basicSalary: Number(payslip.basicSalary),
      hra: Number(payslip.hra),
      allowances: Number(payslip.allowances),
      otherEarnings: Number(payslip.otherEarnings),
      grossEarnings: Number(payslip.grossEarnings),
      pfDeduction: Number(payslip.pfDeduction),
      esiDeduction: Number(payslip.esiDeduction),
      professionalTax: Number(payslip.professionalTax),
      tdsDeduction: Number(payslip.tdsDeduction),
      lopDeduction: Number(payslip.lopDeduction),
      otherDeductions: Number(payslip.otherDeductions),
      totalDeductions: Number(payslip.totalDeductions),
      netSalary: Number(payslip.netSalary),
      paymentMode: payslip.paymentMode,
      paidAt: payslip.paidAt,
    });
  } catch (error: any) {
    console.error("GET /api/payslips/public/[id] error:", error);
    return NextResponse.json({ error: "Failed to load payslip" }, { status: 500 });
  }
}
