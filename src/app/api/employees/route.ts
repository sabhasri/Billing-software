import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { hashPassword } from "@/lib/auth";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const employeeCreateSchema = z.object({
  name: z.string().min(1, "Employee Full Name is required"),
  email: z.string().email("Valid email address is required"),
  phone: z.string().optional().nullable(),
  employeeCode: z.string().optional().nullable(),
  department: z.string().min(1, "Department is required").default("Sales"),
  designation: z.string().min(1, "Designation is required").default("Executive"),
  dateOfJoining: z.string().optional().nullable(),
  roleId: z.string().optional().nullable(),
  role: z.string().optional().nullable(),
  storeId: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).default("Active"),
  address: z.string().optional().nullable(),
  emergencyContact: z.string().optional().nullable(),
  basicSalary: z.number().min(0).default(0),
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

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const departmentFilter = searchParams.get("department")?.trim() || "All";
    const statusFilter = searchParams.get("status")?.trim() || "All";
    const storeFilter = searchParams.get("storeId")?.trim() || "All";

    const defaultStore = await getDefaultStore();
    const whereClause: any = {};

    if (storeFilter !== "All") {
      whereClause.storeId = storeFilter;
    }

    if (statusFilter !== "All") {
      whereClause.status = statusFilter;
    }

    if (departmentFilter !== "All") {
      whereClause.department = departmentFilter;
    }

    if (search) {
      whereClause.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { employeeCode: { contains: search, mode: "insensitive" } },
        { designation: { contains: search, mode: "insensitive" } },
      ];
    }

    const [users, stores, roles] = await Promise.all([
      prisma.user.findMany({
        where: whereClause,
        include: {
          role: { select: { id: true, name: true } },
          store: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.store.findMany({ select: { id: true, name: true } }),
      prisma.role.findMany({ select: { id: true, name: true } }),
    ]);

    const mapped = users.map((u: any) => ({
      id: u.id,
      employeeCode: u.employeeCode || `EMP-${u.id.substring(0, 4).toUpperCase()}`,
      name: u.name,
      email: u.email,
      phone: u.phone || "",
      department: u.department || "Sales",
      designation: u.designation || "Executive",
      dateOfJoining: u.dateOfJoining ? new Date(u.dateOfJoining).toISOString().split("T")[0] : new Date(u.createdAt).toISOString().split("T")[0],
      roleId: u.roleId,
      role: u.role?.name || "Staff",
      storeId: u.storeId,
      storeName: u.store?.name || defaultStore.name,
      status: u.status,
      address: u.address || "",
      emergencyContact: u.emergencyContact || "",
      basicSalary: u.basicSalary ? Number(u.basicSalary) : 0,
      lastLogin: u.lastLogin ? new Date(u.lastLogin).toISOString() : null,
      createdAt: u.createdAt,
    }));

    return NextResponse.json({
      employees: mapped,
      stores,
      roles,
    });
  } catch (error: any) {
    console.error("GET /api/employees error:", error);
    return NextResponse.json({ error: "Failed to fetch employees" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const body = await req.json();
    const validation = employeeCreateSchema.safeParse(body);

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrorMessage = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json({ error: firstErrorMessage, details: fieldErrors }, { status: 400 });
    }

    const data = validation.data;
    const defaultStore = await getDefaultStore();
    const targetStoreId = data.storeId || defaultStore.id;

    // 1. Mobile number validation if provided
    if (data.phone && data.phone.trim()) {
      const cleanPhone = data.phone.replace(/\D/g, "");
      if (cleanPhone.length < 10) {
        return NextResponse.json({ error: "Mobile number must contain at least 10 digits." }, { status: 400 });
      }
    }

    // 2. Email uniqueness check
    const existingEmail = await prisma.user.findFirst({
      where: {
        email: { equals: data.email.trim(), mode: "insensitive" },
      },
    });

    if (existingEmail) {
      return NextResponse.json(
        { error: `An employee account with email '${data.email}' already exists.` },
        { status: 409 }
      );
    }

    // 3. Employee ID / Code generation and uniqueness check
    let finalEmpCode = data.employeeCode?.trim();
    if (finalEmpCode) {
      const existingCode = await prisma.user.findFirst({
        where: {
          employeeCode: { equals: finalEmpCode, mode: "insensitive" },
        },
      });
      if (existingCode) {
        return NextResponse.json(
          { error: `Employee ID '${finalEmpCode}' is already assigned to another employee.` },
          { status: 409 }
        );
      }
    } else {
      const totalCount = await prisma.user.count();
      let seq = totalCount + 1;
      let candidate = `EMP-${String(seq).padStart(4, "0")}`;
      while (await prisma.user.findFirst({ where: { employeeCode: candidate } })) {
        seq++;
        candidate = `EMP-${String(seq).padStart(4, "0")}`;
      }
      finalEmpCode = candidate;
    }

    // 4. Resolve Permission Role
    let targetRoleId = data.roleId;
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

    if (!targetRoleId) {
      let defaultRole = await prisma.role.findFirst({ where: { storeId: targetStoreId, name: "Cashier" } }) ||
                        await prisma.role.findFirst({ where: { storeId: targetStoreId } });
      if (!defaultRole) {
        defaultRole = await prisma.role.create({
          data: { storeId: targetStoreId, name: "Cashier", isCustom: false },
        });
      }
      targetRoleId = defaultRole.id;
    }

    const defaultPassword = "ChangeMe@2026";
    const hashedPassword = await hashPassword(defaultPassword);
    const joiningDateObj = data.dateOfJoining ? new Date(data.dateOfJoining) : new Date();

    // 5. Create Employee User Record
    const newEmp: any = await prisma.user.create({
      data: {
        storeId: targetStoreId,
        roleId: targetRoleId,
        name: data.name.trim(),
        email: data.email.trim().toLowerCase(),
        phone: data.phone ? data.phone.trim() : null,
        employeeCode: finalEmpCode,
        passwordHash: hashedPassword,
        status: data.status,
        department: data.department.trim(),
        designation: data.designation.trim(),
        dateOfJoining: joiningDateObj,
        address: data.address ? data.address.trim() : null,
        emergencyContact: data.emergencyContact ? data.emergencyContact.trim() : null,
        basicSalary: data.basicSalary,
      } as any,
      include: {
        role: { select: { id: true, name: true } },
        store: { select: { id: true, name: true } },
      },
    });

    // 6. Log Audit Trail
    try {
      const sessionUser = await getCurrentUser();
      if (sessionUser) {
        await createAuditLog({
          userId: sessionUser.id,
          module: "Employees",
          action: "Employee Create",
          description: `Added new employee "${newEmp.name}" (${newEmp.employeeCode}) in ${newEmp.department} department (${newEmp.designation})`,
          referenceId: newEmp.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      id: newEmp.id,
      employeeCode: newEmp.employeeCode,
      name: newEmp.name,
      email: newEmp.email,
      phone: newEmp.phone || "",
      department: newEmp.department || "Sales",
      designation: newEmp.designation || "Executive",
      dateOfJoining: newEmp.dateOfJoining ? new Date(newEmp.dateOfJoining).toISOString().split("T")[0] : new Date().toISOString().split("T")[0],
      roleId: newEmp.roleId,
      role: newEmp.role?.name || "Staff",
      storeId: newEmp.storeId,
      storeName: newEmp.store?.name || defaultStore.name,
      status: newEmp.status,
      address: newEmp.address || "",
      emergencyContact: newEmp.emergencyContact || "",
      basicSalary: newEmp.basicSalary ? Number(newEmp.basicSalary) : 0,
      createdAt: newEmp.createdAt,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/employees error:", error);
    return NextResponse.json({ error: "Failed to create employee" }, { status: 500 });
  }
}
