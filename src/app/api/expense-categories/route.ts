import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const categorySchema = z.object({
  name: z.string().min(1, "Category name is required"),
  code: z.string().min(1, "Category code is required"),
  description: z.string().optional().nullable(),
  defaultExpenseAccountId: z.string().optional().nullable(),
  isTaxApplicable: z.boolean().default(false),
  budgetLimit: z.number().min(0).default(0),
});

const DEFAULT_CATEGORIES = [
  { name: "Office Expense", code: "EXP-OFFICE", description: "General office supplies & maintenance", budgetLimit: 50000 },
  { name: "Rent", code: "EXP-RENT", description: "Office & warehouse property rent", budgetLimit: 200000 },
  { name: "Electricity & Utilities", code: "EXP-UTIL", description: "Electricity, water, gas bills", budgetLimit: 30000 },
  { name: "Internet & Telecom", code: "EXP-NET", description: "Broadband and mobile communication", budgetLimit: 15000 },
  { name: "Travel & Conveyance", code: "EXP-TRAVEL", description: "Employee travel, lodging & fuel", budgetLimit: 40000 },
  { name: "Salaries & Wages", code: "EXP-SALARY", description: "Employee payroll and bonuses", budgetLimit: 500000 },
  { name: "Marketing & Advertising", code: "EXP-MKTG", description: "Digital ads, print media, promotions", budgetLimit: 100000 },
  { name: "Software Subscriptions", code: "EXP-SOFTWARE", description: "SaaS tools and cloud hosting", budgetLimit: 25000 },
  { name: "Professional Fees", code: "EXP-PROF", description: "Legal, accounting & consulting", budgetLimit: 35000 },
  { name: "Miscellaneous", code: "EXP-MISC", description: "Other general operational expenses", budgetLimit: 20000 },
];

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    let categories = await prisma.expenseCategory.findMany({
      where: { storeId: store.id },
      orderBy: { name: "asc" },
    });

    if (categories.length === 0) {
      // Seed default categories
      for (const cat of DEFAULT_CATEGORIES) {
        await prisma.expenseCategory.create({
          data: {
            storeId: store.id,
            name: cat.name,
            code: `${cat.code}-${store.id.slice(0, 4)}`,
            description: cat.description,
            budgetLimit: cat.budgetLimit,
          },
        });
      }
      categories = await prisma.expenseCategory.findMany({
        where: { storeId: store.id },
        orderBy: { name: "asc" },
      });
    }

    return NextResponse.json(categories);
  } catch (error: any) {
    console.error("GET /api/expense-categories error:", error);
    return NextResponse.json({ error: "Failed to fetch expense categories" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = categorySchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const data = validation.data;

    const createdCategory = await prisma.$transaction(async (tx) => {
      const category = await tx.expenseCategory.create({
        data: {
          storeId: store.id,
          name: data.name.trim(),
          code: data.code.trim().toUpperCase(),
          description: data.description ? data.description.trim() : null,
          defaultExpenseAccountId: data.defaultExpenseAccountId,
          isTaxApplicable: data.isTaxApplicable,
          budgetLimit: data.budgetLimit,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Expense Management",
        action: "Category Created",
        description: `Created expense category "${category.name}" (Budget Limit: ₹${data.budgetLimit.toFixed(2)})`,
        referenceId: category.id,
        tx,
      });

      return category;
    });

    return NextResponse.json(createdCategory, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/expense-categories error:", error);
    return NextResponse.json({ error: error.message || "Failed to create expense category" }, { status: 400 });
  }
}
