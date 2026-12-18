// Phone: send one scanned barcode to the POS screen. Only the barcode text is used.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deliverScan, desktopSessionValid, pairingForDevice } from "@/lib/scanner/registry";
import { DEVICE_KEY_HEADER, fail, scannerUser } from "@/lib/scanner/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  code: z.string().min(1).max(500),
  scanId: z.string().min(6).max(80),
});

export async function POST(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;

  // Signed in AND holding the device key of a pairing made by this same user.
  const pairing = pairingForDevice(req.headers.get(DEVICE_KEY_HEADER), user.id);
  if (!pairing || pairing.state === "closed") return fail("Disconnected from POS.", 401);
  if (!(await desktopSessionValid(pairing))) return fail("Disconnected from POS.", 401);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Barcode was not read correctly. Scan again.", 400);

  const outcome = await deliverScan(pairing, parsed.data.code, parsed.data.scanId);
  if ("problem" in outcome) {
    switch (outcome.problem) {
      case "screen-closed":
        return fail("The POS screen is not open.", 409);
      case "slow-down":
        return fail("Slow down.", 429);
      case "bad-code":
        return fail("Barcode was not read correctly. Scan again.", 400);
      case "duplicate":
        return NextResponse.json({ status: "duplicate", message: "Already received." });
      default:
        return fail("Disconnected from POS.", 409);
    }
  }
  return NextResponse.json(outcome.result);
}
