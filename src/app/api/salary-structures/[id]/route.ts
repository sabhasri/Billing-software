import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const salaryStructureUpdateSchema = z.object({
  effectiveFrom: z.string().optional(),
  basicSalary: z.number().min(0, "Basic Salary cannot be negative").optional(),
  hra: z.number().min(0, "HRA cannot be negative").optional(),
  allowances: z.number().min(0, "Allowances cannot be negative").optional(),
  otherEarnings: z.number().min(0, "Other Earnings cannot be negative").optional(),
  pfDeduction: z.number().min(0, "PF Deduction cannot be negative").optional(),
  profTaxDeduction: z.number().min(0, "Professional Tax Deduction cannot be negative").optional(),
  otherDeductions: z.number().min(0, "Other Deductions cannot be negative").optional(),
  status: z.enum(["Active", "Historical", "Inactive"]).optional(),
  notes: z.string().optional().nullable(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const salaryDb = (prisma as any).salaryStructure;

    const structure: any = await salaryDb.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true, email: true } },
      },
    });

    if (!structure) {
      return NextResponse.json({ error: "Salary structure not found." }, { status: 404 });
    }

    return NextResponse.json({
      id: structure.id,
      userId: structure.userId,
      employeeCode: structure.user?.employeeCode || `EMP-${structure.userId.substring(0, 4).toUpperCase()}`,
      employeeName: structure.user?.name || "Unknown Employee",
      department: structure.user?.department || "Sales",
      designation: structure.user?.designation || "Executive",
      effectiveFrom: structure.effectiveFrom ? new Date(structure.effectiveFrom).toISOString().split("T")[0] : "",
      effectiveTo: structure.effectiveTo ? new Date(structure.effectiveTo).toISOString().split("T")[0] : null,
      basicSalary: Number(structure.basicSalary),
      hra: Number(structure.hra),
      allowances: Number(structure.allowances),
      otherEarnings: Number(structure.otherEarnings),
      grossSalary: Number(structure.grossSalary),
      pfDeduction: Number(structure.pfDeduction),
      profTaxDeduction: Number(structure.profTaxDeduction),
      otherDeductions: Number(structure.otherDeductions),
      totalDeductions: Number(structure.totalDeductions),
      netSalary: Number(structure.netSalary),
      status: structure.status,
      notes: structure.notes || "",
      updatedAt: structure.updatedAt,
    });
  } catch (error: any) {
    console.error("GET /api/salary-structures/[id] error:", error);
    return NextResponse.json({ error: "Failed to fetch salary structure details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const salaryDb = (prisma as any).salaryStructure;
    const existing: any = await salaryDb.findUnique({ where: { id } });

    if (!existing) {
      return NextResponse.json({ error: "Salary structure not found." }, { status: 404 });
    }

    const body = await req.json();
    const validation = salaryStructureUpdateSchema.safeParse(body);

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const data = validation.data;
    const basic = data.basicSalary !== undefined ? data.basicSalary : Number(existing.basicSalary);
    const hra = data.hra !== undefined ? data.hra : Number(existing.hra);
    const allowances = data.allowances !== undefined ? data.allowances : Number(existing.allowances);
    const otherEarnings = data.otherEarnings !== undefined ? data.otherEarnings : Number(existing.otherEarnings);

    const pf = data.pfDeduction !== undefined ? data.pfDeduction : Number(existing.pfDeduction);
    const profTax = data.profTaxDeduction !== undefined ? data.profTaxDeduction : Number(existing.profTaxDeduction);
    const otherDeductions = data.otherDeductions !== undefined ? data.otherDeductions : Number(existing.otherDeductions);

    const grossSalary = basic + hra + allowances + otherEarnings;
    const totalDeductions = pf + profTax + otherDeductions;
    const netSalary = grossSalary - totalDeductions;

    if (netSalary < 0) {
      return NextResponse.json(
        { error: `Total deductions (₹${totalDeductions.toLocaleString("en-IN")}) cannot exceed Gross Salary (₹${grossSalary.toLocaleString("en-IN")}).` },
        { status: 400 }
      );
    }

    const updateData: any = {
      basicSalary: basic,
      hra,
      allowances,
      otherEarnings,
      grossSalary,
      pfDeduction: pf,
      profTaxDeduction: profTax,
      otherDeductions,
      totalDeductions,
      netSalary,
      notes: data.notes !== undefined ? data.notes : existing.notes,
      status: data.status || existing.status,
    };

    if (data.effectiveFrom) {
      const d = new Date(data.effectiveFrom);
      d.setUTCHours(0, 0, 0, 0);
      updateData.effectiveFrom = d;
    }

    const updated: any = await salaryDb.update({
      where: { id },
      data: updateData,
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true } },
      },
    });

    if (data.basicSalary !== undefined) {
      await prisma.user.update({
        where: { id: existing.userId },
        data: { basicSalary: data.basicSalary },
      });
    }

    try {
      const currentUser = await getCurrentUser();
      if (currentUser) {
        await createAuditLog({
          userId: currentUser.id,
          module: "Salary Structure",
          action: "Salary Structure Updated",
          description: `Updated salary structure for "${updated.user?.name}" to Gross ₹${grossSalary} and Net ₹${netSalary}`,
          referenceId: updated.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      id: updated.id,
      userId: updated.userId,
      employeeCode: updated.user?.employeeCode || `EMP-${updated.userId.substring(0, 4).toUpperCase()}`,
      employeeName: updated.user?.name || "Unknown Employee",
      department: updated.user?.department || "Sales",
      designation: updated.user?.designation || "Executive",
      effectiveFrom: new Date(updated.effectiveFrom).toISOString().split("T")[0],
      effectiveTo: updated.effectiveTo ? new Date(updated.effectiveTo).toISOString().split("T")[0] : null,
      basicSalary: Number(updated.basicSalary),
      hra: Number(updated.hra),
      allowances: Number(updated.allowances),
      otherEarnings: Number(updated.otherEarnings),
      grossSalary: Number(updated.grossSalary),
      pfDeduction: Number(updated.pfDeduction),
      profTaxDeduction: Number(updated.profTaxDeduction),
      otherDeductions: Number(updated.otherDeductions),
      totalDeductions: Number(updated.totalDeductions),
      netSalary: Number(updated.netSalary),
      status: updated.status,
      notes: updated.notes || "",
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT /api/salary-structures/[id] error:", error);
    return NextResponse.json({ error: "Failed to update salary structure" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const salaryDb = (prisma as any).salaryStructure;
    const existing = await salaryDb.findUnique({ where: { id } });

    if (!existing) {
      return NextResponse.json({ error: "Salary structure not found." }, { status: 404 });
    }

    const newStatus = existing.status === "Active" ? "Inactive" : "Active";
    await salaryDb.update({
      where: { id },
      data: { status: newStatus },
    });

    try {
      const currentUser = await getCurrentUser();
      if (currentUser) {
        await createAuditLog({
          userId: currentUser.id,
          module: "Salary Structure",
          action: "Salary Status Toggle",
          description: `Toggled salary structure status to '${newStatus}' for ID ${id}`,
          referenceId: id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      success: true,
      message: `Salary structure status changed to ${newStatus}.`,
      status: newStatus,
    });
  } catch (error: any) {
    console.error("DELETE /api/salary-structures/[id] error:", error);
    return NextResponse.json({ error: "Failed to change salary structure status" }, { status: 500 });
  }
}
