import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { ensureDefaultAccounts } from "@/lib/defaultCOA";
import { z } from "zod";

const createAccountSchema = z.object({
  accountCode: z.string().min(1, "Account Code is required"),
  accountName: z.string().min(1, "Account Name is required"),
  accountType: z.enum(["Assets", "Liabilities", "Equity", "Revenue", "Expenses"]),
  accountGroup: z.string().min(1, "Account Group is required"),
  parentAccountId: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  openingBalance: z.number().default(0),
  currency: z.string().default("INR"),
  allowManualEntries: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("accounts.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    // Initialize default COA if empty
    await ensureDefaultAccounts(store.id);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const type = searchParams.get("type") || "All";
    const group = searchParams.get("group") || "All";
    const status = searchParams.get("status") || "All";

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { accountCode: { contains: search, mode: "insensitive" } },
        { accountName: { contains: search, mode: "insensitive" } },
        { accountGroup: { contains: search, mode: "insensitive" } },
      ];
    }

    if (type !== "All") where.accountType = type;
    if (group !== "All") where.accountGroup = group;
    if (status === "Active") where.isActive = true;
    if (status === "Inactive") where.isActive = false;

    const [allStoreAccounts, filteredAccounts] = await Promise.all([
      prisma.account.findMany({ where: { storeId: store.id } }),
      prisma.account.findMany({
        where,
        include: {
          parentAccount: { select: { id: true, accountCode: true, accountName: true } },
          _count: { select: { childAccounts: true } },
        },
        orderBy: [{ accountCode: "asc" }],
      }),
    ]);

    let assetsCount = 0;
    let liabilitiesCount = 0;
    let equityCount = 0;
    let revenueCount = 0;
    let expensesCount = 0;
    let inactiveCount = 0;

    for (const acc of allStoreAccounts) {
      if (!acc.isActive) inactiveCount++;
      if (acc.accountType === "Assets") assetsCount++;
      if (acc.accountType === "Liabilities") liabilitiesCount++;
      if (acc.accountType === "Equity") equityCount++;
      if (acc.accountType === "Revenue") revenueCount++;
      if (acc.accountType === "Expenses") expensesCount++;
    }

    const mapped = filteredAccounts.map((a) => ({
      id: a.id,
      accountCode: a.accountCode,
      accountName: a.accountName,
      accountType: a.accountType,
      accountGroup: a.accountGroup,
      parentAccountId: a.parentAccountId,
      parentAccountCode: a.parentAccount?.accountCode || null,
      parentAccountName: a.parentAccount?.accountName || null,
      childCount: a._count.childAccounts,
      description: a.description || "",
      openingBalance: Number(a.openingBalance),
      currentBalance: Number(a.currentBalance),
      currency: a.currency,
      isActive: a.isActive,
      allowManualEntries: a.allowManualEntries,
      createdAt: a.createdAt.toISOString(),
    }));

    return NextResponse.json({
      summary: {
        totalAccounts: allStoreAccounts.length,
        assetsCount,
        liabilitiesCount,
        equityCount,
        revenueCount,
        expensesCount,
        inactiveCount,
      },
      accounts: mapped,
    });
  } catch (error: any) {
    console.error("GET /api/accounts error:", error);
    return NextResponse.json({ error: "Failed to fetch Chart of Accounts" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("accounts.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createAccountSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Validate Account Code Uniqueness
    const existingCode = await prisma.account.findUnique({
      where: { storeId_accountCode: { storeId: store.id, accountCode: data.accountCode.trim() } },
    });

    if (existingCode) {
      return NextResponse.json(
        { error: `Account Code "${data.accountCode}" already exists. Account codes must be unique.` },
        { status: 400 }
      );
    }

    // Validate Name uniqueness under same parent
    const existingSibling = await prisma.account.findFirst({
      where: {
        storeId: store.id,
        parentAccountId: data.parentAccountId || null,
        accountName: { equals: data.accountName.trim(), mode: "insensitive" },
      },
    });

    if (existingSibling) {
      return NextResponse.json(
        { error: `An account named "${data.accountName}" already exists under the selected parent account.` },
        { status: 400 }
      );
    }

    const createdAccount = await prisma.$transaction(async (tx) => {
      const acc = await tx.account.create({
        data: {
          storeId: store.id,
          accountCode: data.accountCode.trim(),
          accountName: data.accountName.trim(),
          accountType: data.accountType,
          accountGroup: data.accountGroup.trim(),
          parentAccountId: data.parentAccountId || null,
          description: data.description ? data.description.trim() : null,
          openingBalance: data.openingBalance,
          currentBalance: data.openingBalance,
          currency: data.currency,
          allowManualEntries: data.allowManualEntries,
          isActive: true,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts",
        action: "Account Created",
        description: `Created account ${acc.accountCode} - "${acc.accountName}" (${acc.accountType})`,
        referenceId: acc.id,
        tx,
      });

      return acc;
    });

    return NextResponse.json(createdAccount, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/accounts error:", error);
    return NextResponse.json({ error: "Failed to create account" }, { status: 500 });
  }
}
