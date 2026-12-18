// Product details from the internet, for a barcode BillMaster does not know. Reference only.
import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { cleanCode } from "@/lib/barcode/normalize";
import { lookupProduct } from "@/lib/barcode/providers";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("billing.view");
    if (denied) return denied;

    const outcome = await lookupProduct(cleanCode(req.nextUrl.searchParams.get("code")));
    return NextResponse.json(outcome, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("GET external barcode error:", error);
    return NextResponse.json({ state: "failed" });
  }
}
