import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: {} });

    const { searchParams } = new URL(req.url);
    const period = searchParams.get("period") || "month";

    const now = new Date();
    let dateFrom = new Date();
    if (period === "week") dateFrom.setDate(now.getDate() - 7);
    else if (period === "month") dateFrom.setDate(now.getDate() - 30);
    else if (period === "quarter") dateFrom.setDate(now.getDate() - 90);
    else if (period === "year") dateFrom.setDate(now.getDate() - 365);

    const [
      pendingPOs,
      pendingGRNs,
      totalPurchasesThisMonth,
      overdueBills,
      supplierOutstanding,
      purchaseReturnsCount,
      topSuppliers,
      todayPurchases,
      allPOs,
    ] = await Promise.all([
      prisma.purchaseOrder.count({ where: { status: { in: ["Draft", "Approved", "Sent"] } } }),
      prisma.goodsReceiptNote.count({ where: { status: "Pending" } }),
      prisma.purchaseOrder.aggregate({
        where: { createdAt: { gte: dateFrom }, status: { in: ["Completed", "Partially Received"] } },
        _sum: { total: true },
      }),
      prisma.supplierPayable.count({ where: { storeId: store.id, dueDate: { lt: now }, status: { in: ["Open", "Partially Paid"] } } }),
      prisma.supplier.aggregate({ where: { storeId: store.id }, _sum: { outstandingPayable: true } }),
      prisma.purchaseReturn.count({ where: { storeId: store.id, createdAt: { gte: dateFrom } } }),
      prisma.supplier.findMany({
        where: { storeId: store.id },
        orderBy: { outstandingPayable: "desc" },
        take: 5,
        select: { id: true, name: true, outstandingPayable: true },
      }),
      prisma.purchaseOrder.aggregate({
        where: {
          createdAt: { gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) },
          status: { notIn: ["Cancelled"] },
        },
        _sum: { total: true },
        _count: true,
      }),
      prisma.purchaseOrder.findMany({
        where: { createdAt: { gte: dateFrom } },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, poNumber: true, total: true, status: true, supplier: { select: { name: true } } },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        pendingPOs,
        pendingGRNs,
        totalPurchasesThisMonth: Number(totalPurchasesThisMonth._sum.total || 0),
        overdueBills,
        supplierOutstanding: Number(supplierOutstanding._sum.outstandingPayable || 0),
        purchaseReturnsCount,
        topSuppliers: topSuppliers.map(s => ({ ...s, outstandingPayable: Number(s.outstandingPayable) })),
        todayPurchasesAmount: Number(todayPurchases._sum.total || 0),
        todayPurchasesCount: todayPurchases._count,
        recentPOs: allPOs,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
