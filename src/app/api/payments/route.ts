import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 500 });

    const payments = await prisma.payment.findMany({
      where: { storeId: store.id },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        supplier: { select: { id: true, name: true, phone: true } },
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped = payments.map((p) => ({
      id: p.id,
      direction: p.direction,
      customerId: p.customerId,
      customerName: p.customer?.name || "N/A",
      customerPhone: p.customer?.phone || "N/A",
      supplierId: p.supplierId,
      supplierName: p.supplier?.name || "N/A",
      supplierPhone: p.supplier?.phone || "N/A",
      date: p.date.toISOString().substring(0, 10),
      method: p.method,
      amount: Number(p.amount),
      reference: p.referenceNo || "—",
      notes: p.notes || "",
      cashier: p.user.name,
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Payments error:", error);
    return NextResponse.json({ error: "Failed to fetch payments data" }, { status: 500 });
  }
}
