import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { ensureDefaultAccounts } from "@/lib/defaultCOA";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("accounts.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    await ensureDefaultAccounts(store.id);

    const accounts = await prisma.account.findMany({
      where: { storeId: store.id },
      orderBy: { accountCode: "asc" },
    });

    const types = ["Assets", "Liabilities", "Equity", "Revenue", "Expenses"];
    const tree = types.map((type) => {
      const typeAccounts = accounts.filter((a) => a.accountType === type);
      const rootAccounts = typeAccounts.filter((a) => !a.parentAccountId);

      const buildChildren = (parentId: string): any[] => {
        return typeAccounts
          .filter((a) => a.parentAccountId === parentId)
          .map((child) => ({
            id: child.id,
            accountCode: child.accountCode,
            accountName: child.accountName,
            accountType: child.accountType,
            accountGroup: child.accountGroup,
            currentBalance: Number(child.currentBalance),
            isActive: child.isActive,
            children: buildChildren(child.id),
          }));
      };

      return {
        type,
        totalAccounts: typeAccounts.length,
        totalBalance: Number(typeAccounts.reduce((acc, curr) => acc + Number(curr.currentBalance), 0).toFixed(2)),
        accounts: rootAccounts.map((root) => ({
          id: root.id,
          accountCode: root.accountCode,
          accountName: root.accountName,
          accountType: root.accountType,
          accountGroup: root.accountGroup,
          currentBalance: Number(root.currentBalance),
          isActive: root.isActive,
          children: buildChildren(root.id),
        })),
      };
    });

    return NextResponse.json({ tree });
  } catch (error: any) {
    console.error("GET /api/accounts/tree error:", error);
    return NextResponse.json({ error: "Failed to build Chart of Accounts tree" }, { status: 500 });
  }
}
