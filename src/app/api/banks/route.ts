import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const createBankAccountSchema = z.object({
  accountName: z.string().min(1, "Account name is required"),
  bankName: z.string().min(1, "Bank name is required"),
  branchName: z.string().optional().nullable(),
  accountNumber: z.string().min(1, "Account number is required"),
  ifscCode: z.string().optional().nullable(),
  swiftCode: z.string().optional().nullable(),
  accountType: z.enum(["Savings", "Checking", "Overdraft", "Wallet"]).default("Checking"),
  openingBalance: z.number().min(0, "Opening balance must be non-negative").default(0),
  isDefault: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("banks.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const bankAccounts = await (prisma as any).bankAccount.findMany({
      where: { storeId: store.id },
      include: {
        reconciliations: { orderBy: { statementDate: "desc" }, take: 1 },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    const totalBankBalance = bankAccounts.reduce((acc: number, b: any) => acc + Number(b.currentBalance), 0);

    const recentTransfers = await (prisma as any).bankTransfer.findMany({
      where: { storeId: store.id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    return NextResponse.json({
      summary: {
        totalBankBalance: Number(totalBankBalance.toFixed(2)),
        accountsCount: bankAccounts.length,
      },
      bankAccounts: bankAccounts.map((b: any) => ({
        id: b.id,
        accountName: b.accountName,
        bankName: b.bankName,
        branchName: b.branchName || "—",
        accountNumber: b.accountNumber,
        ifscCode: b.ifscCode || "—",
        swiftCode: b.swiftCode || "—",
        accountType: b.accountType,
        openingBalance: Number(b.openingBalance),
        currentBalance: Number(b.currentBalance),
        currency: b.currency,
        isDefault: b.isDefault,
        status: b.status,
        lastReconciledAt: b.reconciliations[0] ? b.reconciliations[0].statementDate.toISOString().split("T")[0] : null,
      })),
      recentTransfers: recentTransfers.map((t: any) => ({
        id: t.id,
        transferNumber: t.transferNumber,
        fromAccountType: t.fromAccountType,
        toAccountType: t.toAccountType,
        amount: Number(t.amount),
        status: t.status,
        transferDate: t.transferDate.toISOString().split("T")[0],
        createdBy: t.user.name,
      })),
    });
  } catch (error: any) {
    console.error("GET /api/banks error:", error);
    return NextResponse.json({ error: "Failed to fetch bank accounts" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("banks.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createBankAccountSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const createdBank = await prisma.$transaction(async (tx: any) => {
      if (data.isDefault) {
        await tx.bankAccount.updateMany({
          where: { storeId: store.id },
          data: { isDefault: false },
        });
      }

      const bank = await tx.bankAccount.create({
        data: {
          storeId: store.id,
          accountName: data.accountName.trim(),
          bankName: data.bankName.trim(),
          branchName: data.branchName ? data.branchName.trim() : null,
          accountNumber: data.accountNumber.trim(),
          ifscCode: data.ifscCode ? data.ifscCode.trim() : null,
          swiftCode: data.swiftCode ? data.swiftCode.trim() : null,
          accountType: data.accountType,
          openingBalance: data.openingBalance,
          currentBalance: data.openingBalance,
          isDefault: data.isDefault,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Bank Management",
        action: "Bank Account Created",
        description: `Created bank account "${bank.accountName}" (${bank.bankName}) with opening balance ₹${data.openingBalance.toFixed(2)}`,
        referenceId: bank.id,
        tx,
      });

      return bank;
    });

    return NextResponse.json(createdBank, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/banks error:", error);
    return NextResponse.json({ error: "Failed to create bank account" }, { status: 500 });
  }
}
