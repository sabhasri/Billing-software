import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

const userUpdateSchema = z.object({
  name: z.string().min(1, "Name cannot be empty").optional(),
  email: z.string().email("Valid email is required").optional(),
  phone: z.string().optional().nullable(),
  employeeCode: z.string().optional().nullable(),
  roleId: z.string().optional().nullable(),
  role: z.string().optional().nullable(),
  defaultWarehouseId: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).optional(),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const { id } = await params;
    const body = await req.json();
    const validation = userUpdateSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrorMessage = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json(
        { error: firstErrorMessage, details: fieldErrors },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "User account not found" }, { status: 404 });
    }

    const { name, email, phone, employeeCode, roleId, role: roleNameInput, status } = validation.data;

    // 1. Check duplicate email if changed
    if (email && email.toLowerCase() !== existing.email.toLowerCase()) {
      const duplicate = await prisma.user.findFirst({
        where: {
          storeId: existing.storeId,
          email: { equals: email, mode: "insensitive" },
          id: { not: id },
        },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: `User with email '${email}' already exists.` },
          { status: 409 }
        );
      }
    }

    // 2. Resolve Role ID if provided
    let targetRoleId = existing.roleId;
    let targetRoleName = existing.role.name;

    if (roleId && roleId !== existing.roleId) {
      const foundRole = await prisma.role.findUnique({ where: { id: roleId } });
      if (foundRole) {
        targetRoleId = foundRole.id;
        targetRoleName = foundRole.name;
      }
    } else if (roleNameInput && roleNameInput !== existing.role.name) {
      let role = await prisma.role.findFirst({
        where: { storeId: existing.storeId, name: { equals: roleNameInput, mode: "insensitive" } },
      });
      if (!role) {
        role = await prisma.role.create({
          data: { storeId: existing.storeId, name: roleNameInput, isCustom: true },
        });
      }
      targetRoleId = role.id;
      targetRoleName = role.name;
    }

    // 3. Update User in DB
    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(email && { email: email.trim().toLowerCase() }),
        ...(phone !== undefined && { phone: phone ? phone.trim() : null }),
        ...(employeeCode !== undefined && { employeeCode: employeeCode ? employeeCode.trim() : null }),
        ...(validation.data.defaultWarehouseId !== undefined && { defaultWarehouseId: validation.data.defaultWarehouseId }),
        ...(status && { status }),
        roleId: targetRoleId,
      },
      include: { role: { select: { id: true, name: true } } },
    });

    // 4. Audit Log
    try {
      const sessionUser = await getCurrentUser();
      if (sessionUser) {
        let auditAction = "User Updated";
        let auditDescription = `Updated profile for employee "${updated.name}" (${updated.email})`;

        if (existing.roleId !== updated.roleId) {
          auditAction = "Role Changed";
          auditDescription = `Changed role for "${updated.name}" from '${existing.role.name}' to '${updated.role.name}'`;
        } else if (status && status !== existing.status) {
          if (status === "Inactive") {
            auditAction = "User Disabled";
            auditDescription = `Disabled employee account for "${updated.name}" (${updated.email})`;
          } else {
            auditAction = "User Re-activated";
            auditDescription = `Re-activated employee account for "${updated.name}" (${updated.email})`;
          }
        }

        await createAuditLog({
          userId: sessionUser.id,
          module: "Users",
          action: auditAction,
          description: auditDescription,
          referenceId: updated.id,
        });
      }
    } catch (e) {
      console.error("Error creating audit log for user update:", e);
    }

    return NextResponse.json({
      message: "User updated successfully",
      id: updated.id,
      name: updated.name,
      email: updated.email,
      phone: updated.phone || "",
      employeeCode: updated.employeeCode || "",
      roleId: updated.roleId,
      role: updated.role.name,
      status: updated.status,
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT User error:", error);
    return NextResponse.json({ error: "Failed to update employee user" }, { status: 500 });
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

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "User account not found" }, { status: 404 });
    }

    // Do not deactivate the last active admin user
    if (existing.role.name === "Admin") {
      const adminCount = await prisma.user.count({
        where: {
          storeId: existing.storeId,
          role: { name: "Admin" },
          status: "Active",
        },
      });
      if (adminCount <= 1 && existing.status === "Active") {
        return NextResponse.json(
          { error: "Cannot disable the last remaining active Administrator account." },
          { status: 400 }
        );
      }
    }

    // Soft delete: set status to Inactive
    await prisma.user.update({
      where: { id },
      data: { status: "Inactive" },
    });

    try {
      const sessionUser = await getCurrentUser();
      if (sessionUser) {
        await createAuditLog({
          userId: sessionUser.id,
          module: "Users",
          action: "User Disabled",
          description: `Soft-deleted / Disabled employee account "${existing.name}" (${existing.email})`,
          referenceId: existing.id,
        });
      }
    } catch (e) {
      console.error("Error creating audit log for user soft-delete:", e);
    }

    return NextResponse.json({ message: "Employee account disabled successfully (Soft Delete)" });
  } catch (error: any) {
    console.error("DELETE User error:", error);
    return NextResponse.json({ error: "Failed to disable user account" }, { status: 500 });
  }
}
