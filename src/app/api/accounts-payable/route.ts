import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, summary: {}, payables: [] });

    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get("supplierId") || undefined;

    const ageingData = await SupplierLedgerEngine.calculateAgeing(store.id, supplierId);
    return NextResponse.json({ success: true, ...ageingData });
  } catch (error: any) {
    console.error("[GET /api/accounts-payable]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
