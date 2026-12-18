import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

export async function POST(_req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const suppliers = await prisma.supplier.findMany({ where: { storeId: store.id } });

    for (const sup of suppliers) {
      const entries = await prisma.supplierLedger.findMany({
        where: { supplierId: sup.id },
        orderBy: { transactionDate: "asc" },
      });

      let running = 0;
      for (const entry of entries) {
        running = running + Number(entry.credit) - Number(entry.debit);
        await prisma.supplierLedger.update({
          where: { id: entry.id },
          data: { runningBalance: running },
        });
      }

      await prisma.supplier.update({
        where: { id: sup.id },
        data: { outstandingPayable: running },
      });
    }

    const ageingData = await SupplierLedgerEngine.calculateAgeing(store.id);

    return NextResponse.json({
      success: true,
      message: `Recalculated supplier balances for ${suppliers.length} suppliers.`,
      summary: ageingData.summary,
    });
  } catch (error: any) {
    console.error("[POST /api/accounts-payable/recalculate]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
