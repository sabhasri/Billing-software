import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { hashPassword } from "@/lib/auth";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const userCreateSchema = z.object({
  name: z.string().min(1, "Full Name is required"),
  email: z.string().email("Valid email address is required"),
  phone: z.string().optional().nullable(),
  employeeCode: z.string().optional().nullable(),
  roleId: z.string().optional().nullable(),
  role: z.string().optional().nullable(),
  defaultWarehouseId: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).default("Active"),
  password: z.string().min(8, "Password must be at least 8 characters long"),
  confirmPassword: z.string().optional().nullable(),
}).refine(data => {
  if (data.confirmPassword && data.password !== data.confirmPassword) {
    return false;
  }
  return true;
}, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

async function getDefaultStore() {
  let store = await prisma.store.findFirst();
  if (!store) {
    store = await prisma.store.create({
      data: {
        name: "BillMaster Enterprise POS",
        businessType: "Retail",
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
    const users = await prisma.user.findMany({
      where: { storeId: store.id },
      include: { role: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
    });

    const mapped = users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone || "",
      employeeCode: u.employeeCode || `EMP-${u.id.substring(0, 4).toUpperCase()}`,
      roleId: u.roleId,
      role: u.role.name,
      defaultWarehouseId: u.defaultWarehouseId,
      status: u.status,
      lastLogin: u.lastLogin ? u.lastLogin.toISOString() : null,
      createdAt: u.createdAt,
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Users error:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;
    const body = await req.json();
    const validation = userCreateSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrorMessage = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json(
        { error: firstErrorMessage, details: fieldErrors },
        { status: 400 }
      );
    }

    const { name, email, phone, employeeCode, roleId, role: roleNameInput, status, password } = validation.data;
    const store = await getDefaultStore();

    // 1. Unique Email check
    const existingEmail = await prisma.user.findFirst({
      where: {
        storeId: store.id,
        email: { equals: email, mode: "insensitive" },
      },
    });
    if (existingEmail) {
      return NextResponse.json(
        { error: `User with email '${email}' already exists.` },
        { status: 409 }
      );
    }

    // 2. Resolve Role
    let targetRoleId = roleId;
    let resolvedRoleName = "Cashier";

    if (targetRoleId) {
      const foundRole = await prisma.role.findUnique({ where: { id: targetRoleId } });
      if (foundRole) {
        resolvedRoleName = foundRole.name;
      }
    } else if (roleNameInput) {
      let role = await prisma.role.findFirst({
        where: { storeId: store.id, name: { equals: roleNameInput, mode: "insensitive" } },
      });
      if (!role) {
        role = await prisma.role.create({
          data: { storeId: store.id, name: roleNameInput, isCustom: true },
        });
      }
      targetRoleId = role.id;
      resolvedRoleName = role.name;
    } else {
      let defaultRole = await prisma.role.findFirst({
        where: { storeId: store.id, name: "Cashier" },
      });
      if (!defaultRole) {
        defaultRole = await prisma.role.findFirst({ where: { storeId: store.id } });
      }
      if (!defaultRole) {
        defaultRole = await prisma.role.create({
          data: { storeId: store.id, name: "Cashier", isCustom: false },
        });
      }
      targetRoleId = defaultRole.id;
      resolvedRoleName = defaultRole.name;
    }

    // 3. Auto-generate Employee Code if empty
    let finalEmployeeCode = employeeCode?.trim();
    if (!finalEmployeeCode) {
      const totalUserCount = await prisma.user.count({ where: { storeId: store.id } });
      finalEmployeeCode = `EMP-${String(totalUserCount + 1).padStart(3, "0")}`;
    }

    // 4. Hash password with bcrypt
    const hashedPassword = await hashPassword(password);

    // 5. Create user in database
    const user = await prisma.user.create({
      data: {
        storeId: store.id,
        roleId: targetRoleId!,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        phone: phone ? phone.trim() : null,
        employeeCode: finalEmployeeCode,
        passwordHash: hashedPassword,
        defaultWarehouseId: validation.data.defaultWarehouseId || null,
        status,
      },
      include: {
        role: { select: { id: true, name: true } },
      },
    });

    // 6. Log Audit Trail
    try {
      const sessionUser = await getCurrentUser();
      if (sessionUser) {
        await createAuditLog({
          userId: sessionUser.id,
          module: "Users",
          action: "User Create",
          description: `Created employee account "${user.name}" (${user.employeeCode}) with role '${resolvedRoleName}' and status '${status}'`,
          referenceId: user.id,
        });
      }
    } catch (e) {
      console.error("Error creating audit log for user creation:", e);
    }

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone || "",
      employeeCode: user.employeeCode,
      roleId: user.roleId,
      role: user.role.name,
      status: user.status,
      lastLogin: null,
      createdAt: user.createdAt,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST User error:", error);
    return NextResponse.json({ error: "Failed to create employee user" }, { status: 500 });
  }
}
