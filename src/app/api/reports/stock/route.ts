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

    const { searchParams } = new URL(req.url);
    const productId = searchParams.get("productId");

    const transactions = await prisma.inventoryTransaction.findMany({
      where: {
        product: { storeId: store.id },
        ...(productId ? { productId } : {}),
      },
      include: {
        product: { select: { name: true, sku: true } },
        warehouse: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    const mapped = transactions.map((t) => ({
      id: t.id,
      transactionNo: t.transactionNo,
      productName: t.product.name,
      sku: t.product.sku,
      warehouseName: t.warehouse ? t.warehouse.name : "Main Store",
      movementType: t.movementType,
      quantity: t.quantity,
      previousStock: t.previousStock,
      newStock: t.newStock,
      unitCost: Number(t.unitCost),
      totalValue: Number(t.totalValue),
      remarks: t.remarks || "—",
      createdAt: t.createdAt.toISOString(),
    }));

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      totalTransactions: mapped.length,
      data: mapped,
    });
  } catch (error: any) {
    console.error("GET /api/reports/stock error:", error);
    return NextResponse.json({ error: "Failed to generate stock report" }, { status: 500 });
  }
}
