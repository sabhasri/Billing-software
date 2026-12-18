import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const openReceivables = await prisma.customerReceivable.findMany({
      where: {
        storeId: store.id,
        amountOutstanding: { gt: 0 },
        status: { in: ["Open", "Partially Paid", "Overdue"] },
      },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
      },
    });

    const now = new Date();

    const customerMap: Record<string, any> = {};

    let totalCurrent = 0;
    let total1_30 = 0;
    let total31_60 = 0;
    let total61_90 = 0;
    let total91_180 = 0;
    let total180Plus = 0;

    for (const r of openReceivables) {
      const due = new Date(r.dueDate);
      const outAmt = Number(r.amountOutstanding);
      const days = Math.max(0, Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));

      const cid = r.customerId;
      if (!customerMap[cid]) {
        customerMap[cid] = {
          customerId: cid,
          customerName: r.customer.name,
          customerPhone: r.customer.phone || "—",
          current: 0,
          days1_30: 0,
          days31_60: 0,
          days61_90: 0,
          days91_180: 0,
          days180Plus: 0,
          totalOutstanding: 0,
        };
      }

      if (days === 0) {
        customerMap[cid].current += outAmt;
        totalCurrent += outAmt;
      } else if (days <= 30) {
        customerMap[cid].days1_30 += outAmt;
        total1_30 += outAmt;
      } else if (days <= 60) {
        customerMap[cid].days31_60 += outAmt;
        total31_60 += outAmt;
      } else if (days <= 90) {
        customerMap[cid].days61_90 += outAmt;
        total61_90 += outAmt;
      } else if (days <= 180) {
        customerMap[cid].days91_180 += outAmt;
        total91_180 += outAmt;
      } else {
        customerMap[cid].days180Plus += outAmt;
        total180Plus += outAmt;
      }

      customerMap[cid].totalOutstanding += outAmt;
    }

    const customersAging = Object.values(customerMap).map((c: any) => ({
      ...c,
      current: Number(c.current.toFixed(2)),
      days1_30: Number(c.days1_30.toFixed(2)),
      days31_60: Number(c.days31_60.toFixed(2)),
      days61_90: Number(c.days61_90.toFixed(2)),
      days91_180: Number(c.days91_180.toFixed(2)),
      days180Plus: Number(c.days180Plus.toFixed(2)),
      totalOutstanding: Number(c.totalOutstanding.toFixed(2)),
    }));

    return NextResponse.json({
      summary: {
        totalCurrent: Number(totalCurrent.toFixed(2)),
        total1_30: Number(total1_30.toFixed(2)),
        total31_60: Number(total31_60.toFixed(2)),
        total61_90: Number(total61_90.toFixed(2)),
        total91_180: Number(total91_180.toFixed(2)),
        total180Plus: Number(total180Plus.toFixed(2)),
        grandTotal: Number((totalCurrent + total1_30 + total31_60 + total61_90 + total91_180 + total180Plus).toFixed(2)),
      },
      customers: customersAging,
    });
  } catch (error: any) {
    console.error("GET /api/receivables/aging error:", error);
    return NextResponse.json({ error: "Failed to fetch Receivables Aging Analysis" }, { status: 500 });
  }
}
