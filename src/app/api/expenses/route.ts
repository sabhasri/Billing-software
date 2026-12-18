import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const createExpenseSchema = z.object({
  expenseDate: z.string().optional(),
  categoryId: z.string().min(1, "Expense category is required"),
  vendorId: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  costCenterId: z.string().optional().nullable(),
  paymentMethod: z.enum(["Cash", "Bank Transfer", "Cheque", "UPI", "Credit Card", "Debit Card"]).default("Cash"),
  cashAccountId: z.string().optional().nullable(),
  bankAccountId: z.string().optional().nullable(),
  amount: z.number().positive("Amount must be greater than zero"),
  taxAmount: z.number().min(0).default(0),
  description: z.string().optional().nullable(),
  referenceNumber: z.string().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  receiptUrl: z.string().optional().nullable(),
  autoApprove: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const categoryId = searchParams.get("categoryId");
    const status = searchParams.get("status") || "All";
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { expenseNumber: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { invoiceNumber: { contains: search, mode: "insensitive" } },
      ];
    }

    if (categoryId && categoryId !== "All") where.categoryId = categoryId;
    if (status !== "All") where.status = status;

    if (startDate || endDate) {
      where.expenseDate = {};
      if (startDate) where.expenseDate.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        where.expenseDate.lte = eDate;
      }
    }

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [expenses, totalCount, allMonthlyExpenses, pendingCount] = await Promise.all([
      prisma.expense.findMany({
        where,
        include: {
          category: { select: { name: true, code: true, budgetLimit: true } },
          creator: { select: { name: true } },
          approver: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.expense.count({ where }),
      prisma.expense.findMany({
        where: { storeId: store.id, expenseDate: { gte: monthStart }, status: "Approved" },
        select: { totalAmount: true },
      }),
      prisma.expense.count({
        where: { storeId: store.id, status: "Pending" },
      }),
    ]);

    const monthlyTotal = allMonthlyExpenses.reduce((acc, e) => acc + Number(e.totalAmount), 0);

    return NextResponse.json({
      summary: {
        monthlyExpenses: Number(monthlyTotal.toFixed(2)),
        pendingApprovalsCount: pendingCount,
        totalExpensesCount: totalCount,
      },
      expenses: expenses.map((e) => ({
        id: e.id,
        expenseNumber: e.expenseNumber,
        expenseDate: e.expenseDate.toISOString().split("T")[0],
        categoryName: e.category.name,
        categoryId: e.categoryId,
        amount: Number(e.amount),
        taxAmount: Number(e.taxAmount),
        totalAmount: Number(e.totalAmount),
        paymentMethod: e.paymentMethod,
        description: e.description || "—",
        invoiceNumber: e.invoiceNumber || "—",
        receiptUrl: e.receiptUrl || null,
        status: e.status,
        createdBy: e.creator.name,
        approvedBy: e.approver ? e.approver.name : null,
      })),
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/expenses error:", error);
    return NextResponse.json({ error: "Failed to fetch expenses" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("expenses.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createExpenseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const data = validation.data;

    const category = await prisma.expenseCategory.findUnique({ where: { id: data.categoryId } });
    if (!category) return NextResponse.json({ error: "Expense category not found" }, { status: 404 });

    const totalAmount = data.amount + data.taxAmount;

    // Check Budget Limit
    if (Number(category.budgetLimit) > 0) {
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const categoryMonthlyExpenses = await prisma.expense.aggregate({
        where: { storeId: store.id, categoryId: category.id, expenseDate: { gte: monthStart }, status: "Approved" },
        _sum: { totalAmount: true },
      });

      const currentSum = categoryMonthlyExpenses._sum.totalAmount ? Number(categoryMonthlyExpenses._sum.totalAmount) : 0;
      if (currentSum + totalAmount > Number(category.budgetLimit)) {
        console.warn(`Budget Warning: Expense of ₹${totalAmount.toFixed(2)} exceeds category "${category.name}" monthly budget limit of ₹${Number(category.budgetLimit).toFixed(2)}`);
      }
    }

    // Generate Expense Number EXP-2026-000001
    const year = new Date().getFullYear();
    const count = await prisma.expense.count({ where: { storeId: store.id } });
    const expenseNumber = `EXP-${year}-${String(count + 1).padStart(6, "0")}`;

    const isApproved = data.autoApprove;
    const initialStatus = isApproved ? "Approved" : "Pending";

    const createdExpense = await prisma.$transaction(async (tx) => {
      const expense = await tx.expense.create({
        data: {
          storeId: store.id,
          expenseNumber,
          expenseDate: data.expenseDate ? new Date(data.expenseDate) : new Date(),
          categoryId: category.id,
          vendorId: data.vendorId || null,
          departmentId: data.departmentId || null,
          costCenterId: data.costCenterId || null,
          paymentMethod: data.paymentMethod,
          cashAccountId: data.cashAccountId || null,
          bankAccountId: data.bankAccountId || null,
          amount: data.amount,
          taxAmount: data.taxAmount,
          totalAmount,
          description: data.description ? data.description.trim() : null,
          referenceNumber: data.referenceNumber ? data.referenceNumber.trim() : null,
          invoiceNumber: data.invoiceNumber ? data.invoiceNumber.trim() : null,
          receiptUrl: data.receiptUrl || null,
          status: initialStatus,
          approvalStatus: initialStatus,
          approvedBy: isApproved ? user.id : null,
          approvedAt: isApproved ? new Date() : null,
          createdBy: user.id,
        },
      });

      // Update Cash or Bank Account if approved immediately
      if (isApproved) {
        if (data.paymentMethod === "Cash" && data.cashAccountId) {
          await tx.cashAccount.update({
            where: { id: data.cashAccountId },
            data: { currentBalance: { decrement: totalAmount } },
          });
        } else if (data.paymentMethod !== "Cash" && data.bankAccountId) {
          await tx.bankAccount.update({
            where: { id: data.bankAccountId },
            data: { currentBalance: { decrement: totalAmount } },
          });
        }

        // Automatic General Ledger Posting (Debit 5100 Operating Expense, Credit 1000/1010 Cash/Bank)
        const creditCode = data.paymentMethod === "Cash" ? "1000" : "1010";
        await postVoucherTransaction({
          storeId: store.id,
          userId: user.id,
          voucherNumber: expenseNumber,
          voucherType: "Expense Voucher",
          referenceType: "Expense",
          referenceId: expense.id,
          transactionDate: new Date(),
          description: `Expense #${expenseNumber}: ${category.name} (${data.description || ""})`,
          lines: [
            { accountCode: "5100", debit: data.amount, credit: 0, description: `Debit 5100 Expense (${category.name})` },
            ...(data.taxAmount > 0 ? [{ accountCode: "2200", debit: data.taxAmount, credit: 0, description: `Debit 2200 Tax Input` }] : []),
            { accountCode: creditCode, debit: 0, credit: totalAmount, description: `Credit ${creditCode} for Expense` },
          ],
          tx,
        });
      }

      await createAuditLog({
        userId: user.id,
        module: "Expense Management",
        action: isApproved ? "Expense Created & Approved" : "Expense Submitted",
        description: `Created expense #${expenseNumber} of ₹${totalAmount.toFixed(2)} under category "${category.name}"`,
        referenceId: expense.id,
        tx,
      });

      return expense;
    });

    return NextResponse.json(createdExpense, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/expenses error:", error);
    return NextResponse.json({ error: error.message || "Failed to create expense" }, { status: 400 });
  }
}
