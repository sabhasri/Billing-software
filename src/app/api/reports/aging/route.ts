import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("reports.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const now = new Date();

    const batches = await prisma.inventoryBatch.findMany({
      where: { product: { storeId: store.id }, quantityAvailable: { gt: 0 } },
      include: {
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true } },
      },
      orderBy: { receivedDate: "asc" },
    });

    let bucket0to30 = 0;
    let bucket31to60 = 0;
    let bucket61to90 = 0;
    let bucket91to180 = 0;
    let bucket180Plus = 0;

    const mapped = batches.map((b) => {
      const recDate = new Date(b.receivedDate);
      const ageDays = Math.floor((now.getTime() - recDate.getTime()) / (1000 * 60 * 60 * 24));
      const val = Number((b.quantityAvailable * Number(b.unitCost)).toFixed(2));

      if (ageDays <= 30) bucket0to30 += val;
      else if (ageDays <= 60) bucket31to60 += val;
      else if (ageDays <= 90) bucket61to90 += val;
      else if (ageDays <= 180) bucket91to180 += val;
      else bucket180Plus += val;

      return {
        id: b.id,
        batchNumber: b.batchNumber,
        productName: b.product.name,
        sku: b.product.sku,
        warehouseName: b.warehouse.name,
        quantityAvailable: b.quantityAvailable,
        unitCost: Number(b.unitCost),
        totalValue: val,
        receivedDate: recDate.toISOString().split("T")[0],
        ageDays,
        ageCategory: ageDays <= 30 ? "0-30 Days" : ageDays <= 60 ? "31-60 Days" : ageDays <= 90 ? "61-90 Days" : ageDays <= 180 ? "91-180 Days" : "180+ Days (Dead Stock)",
      };
    });

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      buckets: {
        "0-30 Days": Number(bucket0to30.toFixed(2)),
        "31-60 Days": Number(bucket31to60.toFixed(2)),
        "61-90 Days": Number(bucket61to90.toFixed(2)),
        "91-180 Days": Number(bucket91to180.toFixed(2)),
        "180+ Days": Number(bucket180Plus.toFixed(2)),
      },
      data: mapped,
    });
  } catch (error: any) {
    console.error("GET /api/reports/aging error:", error);
    return NextResponse.json({ error: "Failed to generate inventory aging report" }, { status: 500 });
  }
}
