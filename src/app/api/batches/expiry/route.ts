import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const in7Days = new Date();
    in7Days.setDate(in7Days.getDate() + 7);

    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);

    const storeBatches = await prisma.inventoryBatch.findMany({
      where: { product: { storeId: store.id } },
      select: {
        id: true,
        expiryDate: true,
        quantityAvailable: true,
        unitCost: true,
        serialNumber: true,
        isRecalled: true,
        status: true,
      },
    });

    let expiredCount = 0;
    let expiringTodayCount = 0;
    let expiring7DaysCount = 0;
    let expiring30DaysCount = 0;
    let totalSerialCount = 0;
    let totalBatchValue = 0;
    let recalledCount = 0;

    for (const b of storeBatches) {
      const val = Number((b.quantityAvailable * Number(b.unitCost)).toFixed(2));
      totalBatchValue += val;
      if (b.serialNumber) totalSerialCount++;
      if (b.isRecalled) recalledCount++;

      if (b.expiryDate) {
        const exp = new Date(b.expiryDate);
        if (exp < now) {
          expiredCount++;
        } else {
          if (exp >= todayStart && exp <= todayEnd) expiringTodayCount++;
          if (exp <= in7Days) expiring7DaysCount++;
          if (exp <= in30Days) expiring30DaysCount++;
        }
      }
    }

    return NextResponse.json({
      totalBatchCount: storeBatches.length,
      totalSerialCount,
      recalledCount,
      expiredCount,
      expiringTodayCount,
      expiring7DaysCount,
      expiring30DaysCount,
      totalBatchValue: Number(totalBatchValue.toFixed(2)),
    });
  } catch (error: any) {
    console.error("GET /api/batches/expiry error:", error);
    return NextResponse.json({ error: "Failed to fetch expiry dashboard metrics" }, { status: 500 });
  }
}
