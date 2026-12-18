import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const roleUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  permissions: z.array(
    z.object({
      category: z.string(),
      canView: z.boolean().default(false),
      canCreate: z.boolean().default(false),
      canEdit: z.boolean().default(false),
      canDelete: z.boolean().default(false),
      canApprove: z.boolean().default(false),
      canExport: z.boolean().default(false),
    })
  ).optional(),
});

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;
    const { id } = await params;
    const body = await req.json();
    const validation = roleUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const existing = await prisma.role.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    const { name, permissions } = validation.data;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedRole = await tx.role.update({
        where: { id },
        data: { ...(name && { name }) },
      });

      if (permissions) {
        // Delete existing permissions for this role
        await tx.permission.deleteMany({ where: { roleId: id } });

        // Recreate with updated values
        if (permissions.length > 0) {
          await tx.permission.createMany({
            data: permissions.map((p) => ({
              roleId: id,
              category: p.category,
              canView: p.canView,
              canCreate: p.canCreate,
              canEdit: p.canEdit,
              canDelete: p.canDelete,
              canApprove: p.canApprove,
              canExport: p.canExport,
            })),
          });
        }
      }

      await createAuditLog({
        userId: user.id,
        module: "Roles",
        action: "Update Permissions",
        description: `Updated matrix permissions for role ${updatedRole.name}`,
        referenceId: updatedRole.id,
        tx,
      });

      return updatedRole;
    });

    return NextResponse.json({ message: "Role updated successfully", id: updated.id, name: updated.name });
  } catch (error: any) {
    console.error("PUT Role error:", error);
    return NextResponse.json({ error: "Failed to update role" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;
    const { id } = await params;
    const existing = await prisma.role.findUnique({
      where: { id },
      include: { users: { select: { id: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    if (existing.users.length > 0) {
      return NextResponse.json(
        { error: `Cannot delete role: ${existing.users.length} users are assigned to it.` },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.role.delete({ where: { id } });

      await createAuditLog({
        userId: user.id,
        module: "Roles",
        action: "Delete",
        description: `Deleted custom access role "${existing.name}"`,
        referenceId: existing.id,
        tx,
      });
    });
    return NextResponse.json({ message: "Role deleted successfully" });
  } catch (error: any) {
    console.error("DELETE Role error:", error);
    return NextResponse.json({ error: "Failed to delete role" }, { status: 500 });
  }
}
