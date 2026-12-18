import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const updateAccountSchema = z.object({
  accountName: z.string().optional(),
  accountGroup: z.string().optional(),
  parentAccountId: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  openingBalance: z.number().optional(),
  isActive: z.boolean().optional(),
  allowManualEntries: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("accounts.view");
    if (denied) return denied;

    const { id } = await params;
    const account = await prisma.account.findUnique({
      where: { id },
      include: {
        parentAccount: { select: { id: true, accountCode: true, accountName: true } },
        childAccounts: { select: { id: true, accountCode: true, accountName: true, currentBalance: true, isActive: true } },
      },
    });

    if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    return NextResponse.json(account);
  } catch (error: any) {
    console.error("GET /api/accounts/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch account details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("accounts.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.account.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    const body = await req.json();
    const validation = updateAccountSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const updatedAccount = await prisma.$transaction(async (tx) => {
      const oldBal = Number(existing.openingBalance);
      const newBal = data.openingBalance !== undefined ? data.openingBalance : oldBal;
      const balDiff = newBal - oldBal;

      const acc = await tx.account.update({
        where: { id },
        data: {
          accountName: data.accountName ? data.accountName.trim() : existing.accountName,
          accountGroup: data.accountGroup ? data.accountGroup.trim() : existing.accountGroup,
          parentAccountId: data.parentAccountId !== undefined ? data.parentAccountId : existing.parentAccountId,
          description: data.description !== undefined ? data.description : existing.description,
          openingBalance: newBal,
          currentBalance: Number(existing.currentBalance) + balDiff,
          isActive: data.isActive !== undefined ? data.isActive : existing.isActive,
          allowManualEntries: data.allowManualEntries !== undefined ? data.allowManualEntries : existing.allowManualEntries,
        },
      });

      // Audit logs
      if (data.isActive !== undefined && data.isActive !== existing.isActive) {
        await createAuditLog({
          userId: user.id,
          module: "Accounts",
          action: data.isActive ? "Account Activated" : "Account Deactivated",
          description: `${data.isActive ? "Activated" : "Deactivated"} account ${acc.accountCode} - "${acc.accountName}"`,
          referenceId: acc.id,
          tx,
        });
      }

      if (data.openingBalance !== undefined && data.openingBalance !== oldBal) {
        await createAuditLog({
          userId: user.id,
          module: "Accounts",
          action: "Opening Balance Changed",
          description: `Updated opening balance for account ${acc.accountCode} from ${oldBal} to ${newBal}`,
          referenceId: acc.id,
          tx,
        });
      }

      await createAuditLog({
        userId: user.id,
        module: "Accounts",
        action: "Account Updated",
        description: `Updated details for account ${acc.accountCode} - "${acc.accountName}"`,
        referenceId: acc.id,
        tx,
      });

      return acc;
    });

    return NextResponse.json(updatedAccount);
  } catch (error: any) {
    console.error("PUT /api/accounts/:id error:", error);
    return NextResponse.json({ error: "Failed to update account" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("accounts.delete");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const account = await prisma.account.findUnique({
      where: { id },
      include: { _count: { select: { childAccounts: true } } },
    });

    if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

    if (account._count.childAccounts > 0) {
      return NextResponse.json(
        { error: `Cannot delete account "${account.accountName}". It has ${account._count.childAccounts} sub-accounts.` },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.account.delete({ where: { id } });

      await createAuditLog({
        userId: user.id,
        module: "Accounts",
        action: "Account Deleted",
        description: `Deleted account ${account.accountCode} - "${account.accountName}"`,
        referenceId: account.id,
        tx,
      });
    });

    return NextResponse.json({ success: true, message: `Account "${account.accountName}" deleted successfully.` });
  } catch (error: any) {
    console.error("DELETE /api/accounts/:id error:", error);
    return NextResponse.json({ error: "Failed to delete account" }, { status: 500 });
  }
}
