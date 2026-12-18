import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const roleCreateSchema = z.object({
  name: z.string().min(1, "Role name is required"),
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
  ).optional().default([]),
});

async function getDefaultStore() {
  let store = await prisma.store.findFirst();
  if (!store) {
    store = await prisma.store.create({
      data: {
        name: "BillMaster Enterprise POS",
        address: "Sector 5, Rohini, Delhi",
        phone: "+91 98765 43210",
        email: "billing@billmaster.com",
      },
    });
  }
  return store;
}

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;
    const store = await getDefaultStore();

    const roles = await prisma.role.findMany({
      where: { storeId: store.id },
      include: {
        permissions: true,
        users: { select: { id: true, name: true, email: true, status: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    const mapped = roles.map((r) => ({
      id: r.id,
      name: r.name,
      isCustom: r.isCustom,
      userCount: r.users.length,
      users: r.users,
      permissions: r.permissions.map((p) => ({
        id: p.id,
        category: p.category,
        canView: p.canView,
        canCreate: p.canCreate,
        canEdit: p.canEdit,
        canDelete: p.canDelete,
        canApprove: p.canApprove,
        canExport: p.canExport,
      })),
      createdAt: r.createdAt,
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Roles error:", error);
    return NextResponse.json({ error: "Failed to fetch roles" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;
    const body = await req.json();
    const validation = roleCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, permissions } = validation.data;
    const store = await getDefaultStore();

    // Check for duplicate role name
    const existing = await prisma.role.findFirst({
      where: { storeId: store.id, name: { equals: name, mode: "insensitive" } },
    });
    if (existing) {
      return NextResponse.json({ error: `Role '${name}' already exists.` }, { status: 400 });
    }

    const role = await prisma.$transaction(async (tx) => {
      const newRole = await tx.role.create({
        data: { storeId: store.id, name, isCustom: true },
      });

      if (permissions && permissions.length > 0) {
        await tx.permission.createMany({
          data: permissions.map((p) => ({
            roleId: newRole.id,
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

      await createAuditLog({
        userId: user.id,
        module: "Roles",
        action: "Role Create",
        description: `Created custom access role ${newRole.name}`,
        referenceId: newRole.id,
        tx,
      });

      return newRole;
    });

    return NextResponse.json(
      { id: role.id, name: role.name, isCustom: role.isCustom, userCount: 0, users: [], permissions },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Role error:", error);
    return NextResponse.json({ error: "Failed to create role" }, { status: 500 });
  }
}
