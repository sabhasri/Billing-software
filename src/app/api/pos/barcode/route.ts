// POS billing: which product has this barcode? Reads only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/permissions";
import { cleanCode } from "@/lib/barcode/normalize";
import { findByBarcode, stockByWarehouse, toPosProduct } from "@/lib/barcode/lookup";

// The shop's record does not change while billing, so it is not read again for every scan.
let storeId: { id: string; until: number } | null = null;
async function currentStoreId(): Promise<string | null> {
  if (storeId && storeId.until > Date.now()) return storeId.id;
  const store = await prisma.store.findFirst({ select: { id: true } });
  storeId = store ? { id: store.id, until: Date.now() + 60 * 1000 } : null;
  return store?.id ?? null;
}

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("billing.view");
    if (denied) return denied;

    const code = cleanCode(req.nextUrl.searchParams.get("code"));
    if (!code) return NextResponse.json({ error: "Barcode is required." }, { status: 400 });

    const id = await currentStoreId();
    const hit = id ? await findByBarcode(prisma, id, code) : null;
    if (!hit) return NextResponse.json({ found: false });

    if (hit.product.status !== "Active") {
      return NextResponse.json({ found: true, inactive: true, name: hit.product.name });
    }
    return NextResponse.json({
      found: true,
      packSize: hit.packSize,
      product: toPosProduct(hit.product),
      stock: stockByWarehouse(hit.product),
    });
  } catch (error) {
    console.error("GET POS barcode error:", error);
    return NextResponse.json({ error: "Could not check this barcode." }, { status: 500 });
  }
}
