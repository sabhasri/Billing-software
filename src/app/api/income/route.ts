import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const createIncomeSchema = z.object({
  incomeDate: z.string().optional(),
  categoryId: z.string().min(1, "Income category is required"),
  customerId: z.string().optional().nullable(),
  paymentMethod: z.enum(["Cash", "Bank Transfer", "Cheque", "UPI", "Credit Card", "Debit Card"]).default("Cash"),
  cashAccountId: z.string().optional().nullable(),
  bankAccountId: z.string().optional().nullable(),
  amount: z.number().positive("Amount must be greater than zero"),
  taxAmount: z.number().min(0).default(0),
  description: z.string().optional().nullable(),
  referenceNumber: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
});

const DEFAULT_INCOME_CATEGORIES = [
  { name: "Other Income", code: "INC-OTHER", description: "General non-operational income" },
  { name: "Interest Income", code: "INC-INTEREST", description: "Interest earned on bank deposits & investments" },
  { name: "Rental Income", code: "INC-RENT", description: "Rental income from subleased properties or equipment" },
  { name: "Commission Income", code: "INC-COMMISSION", description: "Agent or affiliate commissions" },
  { name: "Service & Consulting", code: "INC-SERVICE", description: "Professional services and consultancy fees" },
  { name: "Asset Sale Gain", code: "INC-ASSET", description: "Gain on sale of machinery, vehicle or equipment" },
  { name: "Miscellaneous Income", code: "INC-MISC", description: "Other incidental store revenues" },
];

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("income.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const categoryId = searchParams.get("categoryId");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = { storeId: store.id };
    if (search) {
      where.OR = [
        { incomeNumber: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }
    if (categoryId && categoryId !== "All") where.categoryId = categoryId;

    // Seed default categories if none exist
    let categories = await (prisma as any).incomeCategory.findMany({ where: { storeId: store.id } });
    if (categories.length === 0) {
      for (const cat of DEFAULT_INCOME_CATEGORIES) {
        await (prisma as any).incomeCategory.create({
          data: {
            storeId: store.id,
            name: cat.name,
            code: `${cat.code}-${store.id.slice(0, 4)}`,
            description: cat.description,
          },
        });
      }
      categories = await (prisma as any).incomeCategory.findMany({ where: { storeId: store.id } });
    }

    const [incomes, totalCount] = await Promise.all([
      (prisma as any).income.findMany({
        where,
        include: {
          category: { select: { name: true, code: true } },
          creator: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      (prisma as any).income.count({ where }),
    ]);

    const totalIncomeSum = incomes.reduce((acc: number, i: any) => acc + Number(i.totalAmount), 0);

    return NextResponse.json({
      summary: {
        totalIncome: Number(totalIncomeSum.toFixed(2)),
        count: totalCount,
      },
      categories,
      incomes: incomes.map((i: any) => ({
        id: i.id,
        incomeNumber: i.incomeNumber,
        incomeDate: i.incomeDate.toISOString().split("T")[0],
        categoryName: i.category.name,
        paymentMethod: i.paymentMethod,
        amount: Number(i.amount),
        taxAmount: Number(i.taxAmount),
        totalAmount: Number(i.totalAmount),
        description: i.description || "—",
        referenceNumber: i.referenceNumber || "—",
        createdBy: i.creator.name,
      })),
      total: totalCount,
      page,
      limit,
    });
  } catch (error: any) {
    console.error("GET /api/income error:", error);
    return NextResponse.json({ error: "Failed to fetch income records" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("income.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createIncomeSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const data = validation.data;
    const category = await (prisma as any).incomeCategory.findUnique({ where: { id: data.categoryId } });
    if (!category) return NextResponse.json({ error: "Income category not found" }, { status: 404 });

    const totalAmount = data.amount + data.taxAmount;

    // Generate Income Number INC-2026-000001
    const year = new Date().getFullYear();
    const count = await (prisma as any).income.count({ where: { storeId: store.id } });
    const incomeNumber = `INC-${year}-${String(count + 1).padStart(6, "0")}`;

    const createdIncome = await prisma.$transaction(async (tx: any) => {
      const income = await tx.income.create({
        data: {
          storeId: store.id,
          incomeNumber,
          incomeDate: data.incomeDate ? new Date(data.incomeDate) : new Date(),
          categoryId: category.id,
          customerId: data.customerId || null,
          paymentMethod: data.paymentMethod,
          cashAccountId: data.cashAccountId || null,
          bankAccountId: data.bankAccountId || null,
          amount: data.amount,
          taxAmount: data.taxAmount,
          totalAmount,
          description: data.description ? data.description.trim() : null,
          referenceNumber: data.referenceNumber ? data.referenceNumber.trim() : null,
          invoiceNumber: data.invoiceNumber ? data.invoiceNumber.trim() : null,
          status: "Received",
          createdBy: user.id,
        },
      });

      // Update Cash or Bank Account balance
      if (data.paymentMethod === "Cash" && data.cashAccountId) {
        await tx.cashAccount.update({
          where: { id: data.cashAccountId },
          data: { currentBalance: { increment: totalAmount } },
        });
      } else if (data.paymentMethod !== "Cash" && data.bankAccountId) {
        await tx.bankAccount.update({
          where: { id: data.bankAccountId },
          data: { currentBalance: { increment: totalAmount } },
        });
      }

      // Automatic GL Posting (Debit 1000/1010 Cash/Bank, Credit 4200 Other Income)
      const debitCode = data.paymentMethod === "Cash" ? "1000" : "1010";
      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: incomeNumber,
        voucherType: "Income Voucher",
        referenceType: "Income",
        referenceId: income.id,
        transactionDate: new Date(),
        description: `Income #${incomeNumber}: ${category.name} (${data.description || ""})`,
        lines: [
          { accountCode: debitCode, debit: totalAmount, credit: 0, description: `Debit ${debitCode} Cash/Bank for Income` },
          { accountCode: "4200", debit: 0, credit: data.amount, description: `Credit 4200 Other Income (${category.name})` },
          ...(data.taxAmount > 0 ? [{ accountCode: "2200", debit: 0, credit: data.taxAmount, description: `Credit 2200 Output GST` }] : []),
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Income Management",
        action: "Income Recorded",
        description: `Recorded income #${incomeNumber} of ₹${totalAmount.toFixed(2)} under "${category.name}"`,
        referenceId: income.id,
        tx,
      });

      return income;
    });

    return NextResponse.json(createdIncome, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/income error:", error);
    return NextResponse.json({ error: error.message || "Failed to record income" }, { status: 400 });
  }
}
