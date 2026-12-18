import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const employeeUpdateSchema = z.object({
  name: z.string().min(1, "Employee Full Name is required").optional(),
  email: z.string().email("Valid email address is required").optional(),
  phone: z.string().optional().nullable(),
  employeeCode: z.string().optional().nullable(),
  department: z.string().optional(),
  designation: z.string().optional(),
  dateOfJoining: z.string().optional().nullable(),
  roleId: z.string().optional().nullable(),
  role: z.string().optional().nullable(),
  storeId: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).optional(),
  address: z.string().optional().nullable(),
  emergencyContact: z.string().optional().nullable(),
  basicSalary: z.number().min(0).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const employee: any = await prisma.user.findUnique({
      where: { id },
      include: {
        role: { select: { id: true, name: true } },
        store: { select: { id: true, name: true, address: true, phone: true } },
      },
    });

    if (!employee) {
      return NextResponse.json({ error: "Employee record not found." }, { status: 404 });
    }

    return NextResponse.json({
      id: employee.id,
      employeeCode: employee.employeeCode || `EMP-${employee.id.substring(0, 4).toUpperCase()}`,
      name: employee.name,
      email: employee.email,
      phone: employee.phone || "",
      department: employee.department || "Sales",
      designation: employee.designation || "Executive",
      dateOfJoining: employee.dateOfJoining ? new Date(employee.dateOfJoining).toISOString().split("T")[0] : new Date(employee.createdAt).toISOString().split("T")[0],
      roleId: employee.roleId,
      role: employee.role?.name || "Staff",
      storeId: employee.storeId,
      storeName: employee.store?.name || "BillMaster Main Store",
      status: employee.status,
      address: employee.address || "",
      emergencyContact: employee.emergencyContact || "",
      basicSalary: employee.basicSalary ? Number(employee.basicSalary) : 0,
      lastLogin: employee.lastLogin ? new Date(employee.lastLogin).toISOString() : null,
      createdAt: employee.createdAt,
      updatedAt: employee.updatedAt,
      linkedAccount: {
        email: employee.email,
        status: employee.status,
        permissionRole: employee.role?.name || "Staff",
        twoFactorEnabled: employee.twoFactorEnabled || false,
        lastLogin: employee.lastLogin ? new Date(employee.lastLogin).toLocaleString("en-IN") : "Never",
      },
    });
  } catch (error: any) {
    console.error("GET /api/employees/[id] error:", error);
    return NextResponse.json({ error: "Failed to fetch employee details" }, { status: 500 });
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
    const existing: any = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Employee record not found." }, { status: 404 });
    }

    const body = await req.json();
    const validation = employeeUpdateSchema.safeParse(body);

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrorMessage = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json({ error: firstErrorMessage, details: fieldErrors }, { status: 400 });
    }

    const data = validation.data;

    // 1. Mobile number validation if updated
    if (data.phone && data.phone.trim()) {
      const cleanPhone = data.phone.replace(/\D/g, "");
      if (cleanPhone.length < 10) {
        return NextResponse.json({ error: "Mobile number must contain at least 10 digits." }, { status: 400 });
      }
    }

    // 2. Email Uniqueness check if updated
    if (data.email && data.email.trim().toLowerCase() !== existing.email.toLowerCase()) {
      const emailCollision = await prisma.user.findFirst({
        where: {
          email: { equals: data.email.trim(), mode: "insensitive" },
          id: { not: id },
        },
      });
      if (emailCollision) {
        return NextResponse.json(
          { error: `An employee account with email '${data.email}' already exists.` },
          { status: 409 }
        );
      }
    }

    // 3. Employee ID / Code Uniqueness check if updated
    if (data.employeeCode && data.employeeCode.trim().toUpperCase() !== (existing.employeeCode || "").toUpperCase()) {
      const codeCollision = await prisma.user.findFirst({
        where: {
          employeeCode: { equals: data.employeeCode.trim(), mode: "insensitive" },
          id: { not: id },
        },
      });
      if (codeCollision) {
        return NextResponse.json(
          { error: `Employee ID '${data.employeeCode.trim()}' is already assigned to another employee.` },
          { status: 409 }
        );
      }
    }

    // 4. Resolve Permission Role ID if role name passed
    let targetRoleId = data.roleId;
    const targetStoreId = data.storeId || existing.storeId;

    if (!targetRoleId && data.role) {
      let r = await prisma.role.findFirst({
        where: { storeId: targetStoreId, name: { equals: data.role, mode: "insensitive" } },
      });
      if (!r) {
        r = await prisma.role.create({
          data: { storeId: targetStoreId, name: data.role, isCustom: true },
        });
      }
      targetRoleId = r.id;
    }

    const updateData: any = {};
    if (data.name) updateData.name = data.name.trim();
    if (data.email) updateData.email = data.email.trim().toLowerCase();
    if (data.phone !== undefined) updateData.phone = data.phone ? data.phone.trim() : null;
    if (data.employeeCode !== undefined) updateData.employeeCode = data.employeeCode ? data.employeeCode.trim() : existing.employeeCode;
    if (data.department) updateData.department = data.department.trim();
    if (data.designation) updateData.designation = data.designation.trim();
    if (data.dateOfJoining) updateData.dateOfJoining = new Date(data.dateOfJoining);
    if (data.address !== undefined) updateData.address = data.address ? data.address.trim() : null;
    if (data.emergencyContact !== undefined) updateData.emergencyContact = data.emergencyContact ? data.emergencyContact.trim() : null;
    if (data.basicSalary !== undefined) updateData.basicSalary = data.basicSalary;
    if (data.status) updateData.status = data.status;
    if (data.storeId) updateData.storeId = data.storeId;
    if (targetRoleId) updateData.roleId = targetRoleId;

    const updated: any = await prisma.user.update({
      where: { id },
      data: updateData,
      include: {
        role: { select: { id: true, name: true } },
        store: { select: { id: true, name: true } },
      },
    });

    // 5. Log Audit Trail
    try {
      const sessionUser = await getCurrentUser();
      if (sessionUser) {
        await createAuditLog({
          userId: sessionUser.id,
          module: "Employees",
          action: "Employee Update",
          description: `Updated employee details & role for "${updated.name}" (${updated.employeeCode})`,
          referenceId: updated.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      id: updated.id,
      employeeCode: updated.employeeCode,
      name: updated.name,
      email: updated.email,
      phone: updated.phone || "",
      department: updated.department || "Sales",
      designation: updated.designation || "Executive",
      dateOfJoining: updated.dateOfJoining ? new Date(updated.dateOfJoining).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
      roleId: updated.roleId,
      role: updated.role?.name || "Staff",
      storeId: updated.storeId,
      storeName: updated.store?.name || "BillMaster Main Store",
      status: updated.status,
      address: updated.address || "",
      emergencyContact: updated.emergencyContact || "",
      basicSalary: updated.basicSalary ? Number(updated.basicSalary) : 0,
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT /api/employees/[id] error:", error);
    return NextResponse.json({ error: "Failed to update employee details" }, { status: 500 });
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
    const existing: any = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Employee record not found." }, { status: 404 });
    }

    const newStatus = existing.status === "Active" ? "Inactive" : "Active";
    const updated = await prisma.user.update({
      where: { id },
      data: { status: newStatus },
    });

    try {
      const sessionUser = await getCurrentUser();
      if (sessionUser) {
        await createAuditLog({
          userId: sessionUser.id,
          module: "Employees",
          action: "Employee Status Change",
          description: `Changed status for employee "${existing.name}" (${existing.employeeCode}) to '${newStatus}'`,
          referenceId: existing.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      success: true,
      message: `Employee status changed to ${newStatus} successfully.`,
      status: newStatus,
    });
  } catch (error: any) {
    console.error("DELETE /api/employees/[id] error:", error);
    return NextResponse.json({ error: "Failed to update employee status" }, { status: 500 });
  }
}
