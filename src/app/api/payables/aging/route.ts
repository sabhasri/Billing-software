import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("payables.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const openPayables = await prisma.supplierPayable.findMany({
      where: {
        storeId: store.id,
        amountOutstanding: { gt: 0 },
        status: { in: ["Open", "Partially Paid", "Overdue"] },
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
      },
    });

    const now = new Date();
    const supplierMap: Record<string, any> = {};

    let totalCurrent = 0;
    let total1_30 = 0;
    let total31_60 = 0;
    let total61_90 = 0;
    let total91_180 = 0;
    let total180Plus = 0;

    for (const p of openPayables) {
      const due = new Date(p.dueDate);
      const outAmt = Number(p.amountOutstanding);
      const days = Math.max(0, Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));

      const sid = p.supplierId;
      if (!supplierMap[sid]) {
        supplierMap[sid] = {
          supplierId: sid,
          supplierName: p.supplier.name,
          supplierPhone: p.supplier.phone || "—",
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
        supplierMap[sid].current += outAmt;
        totalCurrent += outAmt;
      } else if (days <= 30) {
        supplierMap[sid].days1_30 += outAmt;
        total1_30 += outAmt;
      } else if (days <= 60) {
        supplierMap[sid].days31_60 += outAmt;
        total31_60 += outAmt;
      } else if (days <= 90) {
        supplierMap[sid].days61_90 += outAmt;
        total61_90 += outAmt;
      } else if (days <= 180) {
        supplierMap[sid].days91_180 += outAmt;
        total91_180 += outAmt;
      } else {
        supplierMap[sid].days180Plus += outAmt;
        total180Plus += outAmt;
      }

      supplierMap[sid].totalOutstanding += outAmt;
    }

    const suppliersAging = Object.values(supplierMap).map((s: any) => ({
      ...s,
      current: Number(s.current.toFixed(2)),
      days1_30: Number(s.days1_30.toFixed(2)),
      days31_60: Number(s.days31_60.toFixed(2)),
      days61_90: Number(s.days61_90.toFixed(2)),
      days91_180: Number(s.days91_180.toFixed(2)),
      days180Plus: Number(s.days180Plus.toFixed(2)),
      totalOutstanding: Number(s.totalOutstanding.toFixed(2)),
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
      suppliers: suppliersAging,
    });
  } catch (error: any) {
    console.error("GET /api/payables/aging error:", error);
    return NextResponse.json({ error: "Failed to fetch Accounts Payable Aging Analysis" }, { status: 500 });
  }
}
