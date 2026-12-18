import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json([]);

    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get("supplierId") || "";

    const where: any = { storeId: store.id };
    if (supplierId) where.supplierId = supplierId;

    const [payables, totalOutstanding, overdueCount] = await Promise.all([
      prisma.supplierPayable.findMany({
        where,
        orderBy: [{ dueDate: "asc" }, { status: "asc" }],
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          allocations: true,
        },
      }),
      prisma.supplierPayable.aggregate({ where: { ...where, status: { in: ["Open", "Partially Paid"] } }, _sum: { amountOutstanding: true } }),
      prisma.supplierPayable.count({ where: { ...where, dueDate: { lt: new Date() }, status: { in: ["Open", "Partially Paid"] } } }),
    ]);

    // Ageing buckets
    const now = new Date();
    const ageing: Record<string, number> = { "0-30": 0, "31-60": 0, "61-90": 0, "90+": 0 };
    for (const p of payables) {
      if (p.status === "Paid") continue;
      const diff = Math.floor((now.getTime() - new Date(p.dueDate).getTime()) / (1000 * 60 * 60 * 24));
      if (diff <= 30) ageing["0-30"] += Number(p.amountOutstanding);
      else if (diff <= 60) ageing["31-60"] += Number(p.amountOutstanding);
      else if (diff <= 90) ageing["61-90"] += Number(p.amountOutstanding);
      else ageing["90+"] += Number(p.amountOutstanding);
    }

    return NextResponse.json({
      success: true,
      data: payables.map(p => ({
        ...p,
        billAmount: Number(p.billAmount),
        amountPaid: Number(p.amountPaid),
        amountOutstanding: Number(p.amountOutstanding),
        isOverdue: new Date(p.dueDate) < now && p.status !== "Paid",
      })),
      totalOutstanding: Number(totalOutstanding._sum.amountOutstanding || 0),
      overdueCount,
      ageing,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
