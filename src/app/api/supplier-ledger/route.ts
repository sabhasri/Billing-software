import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [] });

    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get("supplierId") || "";
    const transactionType = searchParams.get("transactionType") || "All";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";

    const where: any = { storeId: store.id };
    if (supplierId && supplierId !== "All") where.supplierId = supplierId;
    if (transactionType !== "All") where.transactionType = transactionType;

    if (startDate || endDate) {
      where.transactionDate = {};
      if (startDate) where.transactionDate.gte = new Date(startDate);
      if (endDate) where.transactionDate.lte = new Date(endDate);
    }

    const entries = await prisma.supplierLedger.findMany({
      where,
      orderBy: { transactionDate: "desc" },
      include: {
        supplier: { select: { id: true, name: true, gstNumber: true } },
        purchaseInvoice: { select: { id: true, invoiceNumber: true, supplierInvoiceNumber: true } },
        user: { select: { id: true, name: true } },
      },
    });

    const totalDebits = entries.reduce((s, e) => s + Number(e.debit), 0);
    const totalCredits = entries.reduce((s, e) => s + Number(e.credit), 0);

    return NextResponse.json({
      success: true,
      data: entries,
      summary: {
        totalEntries: entries.length,
        totalDebits: Number(totalDebits.toFixed(2)),
        totalCredits: Number(totalCredits.toFixed(2)),
        netBalance: Number((totalCredits - totalDebits).toFixed(2)),
      },
    });
  } catch (error: any) {
    console.error("[GET /api/supplier-ledger]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
