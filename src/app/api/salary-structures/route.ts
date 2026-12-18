import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const salaryStructureSchema = z.object({
  userId: z.string().min(1, "Employee ID is required"),
  effectiveFrom: z.string().min(1, "Effective Date is required"),
  basicSalary: z.number().min(0, "Basic Salary cannot be negative"),
  hra: z.number().min(0, "HRA cannot be negative").default(0),
  allowances: z.number().min(0, "Allowances cannot be negative").default(0),
  otherEarnings: z.number().min(0, "Other Earnings cannot be negative").default(0),
  pfDeduction: z.number().min(0, "PF Deduction cannot be negative").default(0),
  profTaxDeduction: z.number().min(0, "Professional Tax Deduction cannot be negative").default(0),
  otherDeductions: z.number().min(0, "Other Deductions cannot be negative").default(0),
  notes: z.string().optional().nullable(),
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

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const defaultStore = await getDefaultStore();
    const { searchParams } = new URL(req.url);

    const userIdFilter = searchParams.get("userId")?.trim();
    const statusFilter = searchParams.get("status")?.trim() || "All";
    const storeFilter = searchParams.get("storeId")?.trim() || "All";
    const search = searchParams.get("search")?.trim() || "";

    // A non-Admin caller may only ever see their OWN store's salary data, no matter what
    // storeId they pass. See BUG-019 in docs/audit/BUG_AND_ERROR_REPORT.md: previously the
    // storeId query parameter was used directly with no check that it matched the requesting
    // user's own store, so any authenticated user holding settings.manage could view another
    // store's compensation data just by changing the parameter.
    const roleName = typeof user.role === "string" ? user.role : user.role?.name;
    const isAdmin = roleName === "Admin";
    if (storeFilter !== "All" && storeFilter !== user.storeId && !isAdmin) {
      return NextResponse.json(
        { error: "You do not have permission to view another store's salary structures." },
        { status: 403 }
      );
    }

    const targetStoreId = storeFilter !== "All" ? storeFilter : defaultStore.id;

    const whereClause: any = {
      storeId: targetStoreId,
    };

    if (statusFilter !== "All") {
      whereClause.status = statusFilter;
    }

    if (userIdFilter && userIdFilter !== "All") {
      whereClause.userId = userIdFilter;
    }

    if (search) {
      whereClause.user = {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { employeeCode: { contains: search, mode: "insensitive" } },
          { department: { contains: search, mode: "insensitive" } },
        ],
      };
    }

    const [structures, employees] = await Promise.all([
      prisma.salaryStructure.findMany({
        where: whereClause,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              employeeCode: true,
              department: true,
              designation: true,
              email: true,
            },
          },
        },
        orderBy: { effectiveFrom: "desc" },
      }),
      prisma.user.findMany({
        where: { storeId: targetStoreId, status: "Active" },
        select: {
          id: true,
          name: true,
          employeeCode: true,
          department: true,
          designation: true,
          basicSalary: true,
        },
        orderBy: { name: "asc" },
      }),
    ]);

    const mapped = (structures || []).map((s: any) => ({
      id: s.id,
      userId: s.userId,
      employeeCode: s.user?.employeeCode || `EMP-${s.userId.substring(0, 4).toUpperCase()}`,
      employeeName: s.user?.name || "Unknown Employee",
      department: s.user?.department || "Sales",
      designation: s.user?.designation || "Executive",
      effectiveFrom: s.effectiveFrom ? new Date(s.effectiveFrom).toISOString().split("T")[0] : "",
      effectiveTo: s.effectiveTo ? new Date(s.effectiveTo).toISOString().split("T")[0] : null,
      basicSalary: Number(s.basicSalary),
      hra: Number(s.hra),
      allowances: Number(s.allowances),
      otherEarnings: Number(s.otherEarnings),
      grossSalary: Number(s.grossSalary),
      pfDeduction: Number(s.pfDeduction),
      profTaxDeduction: Number(s.profTaxDeduction),
      otherDeductions: Number(s.otherDeductions),
      totalDeductions: Number(s.totalDeductions),
      netSalary: Number(s.netSalary),
      status: s.status,
      notes: s.notes || "",
      createdAt: s.createdAt,
    }));

    return NextResponse.json({
      salaryStructures: mapped,
      employees: (employees || []).map((e: any) => ({
        id: e.id,
        name: e.name,
        employeeCode: e.employeeCode || `EMP-${e.id.substring(0, 4).toUpperCase()}`,
        department: e.department || "Sales",
        designation: e.designation || "Executive",
        basicSalary: e.basicSalary ? Number(e.basicSalary) : 0,
      })),
    });
  } catch (error: any) {
    console.error("GET /api/salary-structures error:", error);
    return NextResponse.json({ error: "Failed to fetch salary structures" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    const body = await req.json();
    const validation = salaryStructureSchema.safeParse(body);

    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const data = validation.data;
    const defaultStore = await getDefaultStore();
    const currentUser = await getCurrentUser();

    const emp = await prisma.user.findUnique({ where: { id: data.userId } });
    if (!emp) {
      return NextResponse.json({ error: "Selected employee not found." }, { status: 404 });
    }

    const grossSalary = data.basicSalary + data.hra + data.allowances + data.otherEarnings;
    const totalDeductions = data.pfDeduction + data.profTaxDeduction + data.otherDeductions;
    const netSalary = grossSalary - totalDeductions;

    if (netSalary < 0) {
      return NextResponse.json(
        { error: `Total deductions (₹${totalDeductions.toLocaleString("en-IN")}) cannot exceed Gross Salary (₹${grossSalary.toLocaleString("en-IN")}).` },
        { status: 400 }
      );
    }

    const newEffectiveFrom = new Date(data.effectiveFrom);
    newEffectiveFrom.setUTCHours(0, 0, 0, 0);

    const activePriorStructures = await prisma.salaryStructure.findMany({
      where: {
        userId: data.userId,
        status: "Active",
      },
    });

    // BUG-018 fix (see docs/audit/BUG_AND_ERROR_REPORT.md): reject a new structure that is
    // back-dated to on/before an existing Active structure's own effectiveFrom, rather than
    // silently closing that prior structure with effectiveTo < its own effectiveFrom. A new
    // structure effective the SAME day as a prior one's effectiveFrom is also rejected (it
    // would produce effectiveTo == effectiveFrom - 1 day, i.e. a zero-or-negative-length prior
    // period) — the caller should pick a later date, or use an explicit historical-insert flow
    // if backdating is genuinely intended (not built here; out of scope for this fix).
    for (const prior of activePriorStructures) {
      const priorEffectiveFrom = new Date(prior.effectiveFrom);
      priorEffectiveFrom.setUTCHours(0, 0, 0, 0);
      if (newEffectiveFrom <= priorEffectiveFrom) {
        return NextResponse.json(
          {
            error: `New effective date (${newEffectiveFrom.toISOString().split("T")[0]}) must be after the currently active salary structure's own effective date (${priorEffectiveFrom.toISOString().split("T")[0]}). Back-dating before an existing structure's start is not supported.`,
          },
          { status: 400 }
        );
      }
    }

    const previousDay = new Date(newEffectiveFrom);
    previousDay.setUTCDate(previousDay.getUTCDate() - 1);

    for (const prior of activePriorStructures) {
      await prisma.salaryStructure.update({
        where: { id: prior.id },
        data: {
          status: "Historical",
          effectiveTo: previousDay,
        },
      });
    }

    await prisma.user.update({
      where: { id: data.userId },
      data: { basicSalary: data.basicSalary },
    });

    const newStructure = await prisma.salaryStructure.create({
      data: {
        storeId: emp.storeId || defaultStore.id,
        userId: data.userId,
        effectiveFrom: newEffectiveFrom,
        effectiveTo: null,
        basicSalary: data.basicSalary,
        hra: data.hra,
        allowances: data.allowances,
        otherEarnings: data.otherEarnings,
        grossSalary,
        pfDeduction: data.pfDeduction,
        profTaxDeduction: data.profTaxDeduction,
        otherDeductions: data.otherDeductions,
        totalDeductions,
        netSalary,
        status: "Active",
        notes: data.notes || null,
        createdById: currentUser?.id || null,
      },
      include: {
        user: { select: { id: true, name: true, employeeCode: true, department: true, designation: true } },
      },
    });

    try {
      if (currentUser) {
        await createAuditLog({
          userId: currentUser.id,
          module: "Salary Structure",
          action: "Salary Structure Created",
          description: `Created new active salary structure for "${emp.name}" (${emp.employeeCode}) with Gross ₹${grossSalary} and Net ₹${netSalary}`,
          referenceId: newStructure.id,
        });
      }
    } catch (e) {
      console.error("Audit log error:", e);
    }

    return NextResponse.json({
      id: newStructure.id,
      userId: newStructure.userId,
      employeeCode: newStructure.user?.employeeCode || `EMP-${newStructure.userId.substring(0, 4).toUpperCase()}`,
      employeeName: newStructure.user?.name || emp.name,
      department: newStructure.user?.department || "Sales",
      designation: newStructure.user?.designation || "Executive",
      effectiveFrom: new Date(newStructure.effectiveFrom).toISOString().split("T")[0],
      effectiveTo: null,
      basicSalary: Number(newStructure.basicSalary),
      hra: Number(newStructure.hra),
      allowances: Number(newStructure.allowances),
      otherEarnings: Number(newStructure.otherEarnings),
      grossSalary: Number(newStructure.grossSalary),
      pfDeduction: Number(newStructure.pfDeduction),
      profTaxDeduction: Number(newStructure.profTaxDeduction),
      otherDeductions: Number(newStructure.otherDeductions),
      totalDeductions: Number(newStructure.totalDeductions),
      netSalary: Number(newStructure.netSalary),
      status: newStructure.status,
      notes: newStructure.notes || "",
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/salary-structures error:", error);
    return NextResponse.json({ error: "Failed to create salary structure" }, { status: 500 });
  }
}
