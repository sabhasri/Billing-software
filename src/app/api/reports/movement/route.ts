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

    const movements = await prisma.inventoryTransaction.findMany({
      where: { product: { storeId: store.id } },
      include: {
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true } },
        user: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    });

    const mapped = movements.map((m) => ({
      id: m.id,
      transactionNo: m.transactionNo,
      productName: m.product.name,
      sku: m.product.sku,
      warehouseName: m.warehouse ? m.warehouse.name : "Main Store",
      userName: m.user ? m.user.name : "System / Automated",
      movementType: m.movementType,
      quantity: m.quantity,
      previousStock: m.previousStock,
      newStock: m.newStock,
      unitCost: Number(m.unitCost),
      totalValue: Number(m.totalValue),
      remarks: m.remarks || "—",
      timestamp: m.createdAt.toISOString(),
    }));

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      totalMovements: mapped.length,
      data: mapped,
    });
  } catch (error: any) {
    console.error("GET /api/reports/movement error:", error);
    return NextResponse.json({ error: "Failed to generate movement report" }, { status: 500 });
  }
}
