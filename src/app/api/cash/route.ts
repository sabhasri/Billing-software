import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const createCashAccountSchema = z.object({
  cashDrawerName: z.string().min(1, "Cash drawer name is required"),
  location: z.string().optional().nullable(),
  openingBalance: z.number().min(0, "Opening balance must be non-negative").default(0),
  isDefault: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("cash.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const cashAccounts = await prisma.cashAccount.findMany({
      where: { storeId: store.id },
      include: {
        closings: { orderBy: { closingDate: "desc" }, take: 1 },
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
    });

    const totalCashBalance = cashAccounts.reduce((acc, c) => acc + Number(c.currentBalance), 0);

    const recentTransactions = await prisma.cashTransaction.findMany({
      where: { storeId: store.id, accountType: "Cash Drawer" },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    return NextResponse.json({
      summary: {
        totalCashBalance: Number(totalCashBalance.toFixed(2)),
        drawersCount: cashAccounts.length,
      },
      cashAccounts: cashAccounts.map((c) => ({
        id: c.id,
        cashDrawerName: c.cashDrawerName,
        location: c.location || "—",
        openingBalance: Number(c.openingBalance),
        currentBalance: Number(c.currentBalance),
        currency: c.currency,
        isDefault: c.isDefault,
        status: c.status,
        lastClosedAt: c.closings[0] ? c.closings[0].closingDate.toISOString() : null,
      })),
      recentTransactions: recentTransactions.map((t) => ({
        id: t.id,
        transactionNumber: t.transactionNumber,
        transactionType: t.transactionType,
        amount: Number(t.amount),
        description: t.description || "—",
        performedBy: t.user.name,
        createdAt: t.createdAt.toISOString(),
      })),
    });
  } catch (error: any) {
    console.error("GET /api/cash error:", error);
    return NextResponse.json({ error: "Failed to fetch cash accounts" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("cash.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createCashAccountSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const createdDrawer = await prisma.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.cashAccount.updateMany({
          where: { storeId: store.id },
          data: { isDefault: false },
        });
      }

      const drawer = await tx.cashAccount.create({
        data: {
          storeId: store.id,
          cashDrawerName: data.cashDrawerName.trim(),
          location: data.location ? data.location.trim() : null,
          openingBalance: data.openingBalance,
          currentBalance: data.openingBalance,
          isDefault: data.isDefault,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Cash Management",
        action: "Cash Account Created",
        description: `Created cash drawer "${drawer.cashDrawerName}" with opening balance ₹${data.openingBalance.toFixed(2)}`,
        referenceId: drawer.id,
        tx,
      });

      return drawer;
    });

    return NextResponse.json(createdDrawer, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/cash error:", error);
    return NextResponse.json({ error: "Failed to create cash account" }, { status: 500 });
  }
}
