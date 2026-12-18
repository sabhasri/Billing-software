// Phone: send the MRP read from a printed label to the POS screen. Only a few small values are
// accepted: the barcode, the number, how sure the reader was, a short text line and the pack size.
// The picture of the label is never sent.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { deliverLabel, desktopSessionValid, pairingForDevice } from "@/lib/scanner/registry";
import { DEVICE_KEY_HEADER, fail, scannerUser } from "@/lib/scanner/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  code: z.string().min(1).max(500),
  scanId: z.string().min(6).max(80),
  mrp: z.number().finite().min(0.01).max(1_000_000),
  source: z.enum(["ocr", "typed"]),
  certainty: z.enum(["high", "medium", "low", "typed"]),
  text: z.string().max(200),
  packSize: z.string().max(40).nullable(),
});

export async function POST(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;

  const pairing = pairingForDevice(req.headers.get(DEVICE_KEY_HEADER), user.id);
  if (!pairing || pairing.state === "closed") return fail("Disconnected from POS.", 401);
  if (!(await desktopSessionValid(pairing))) return fail("Disconnected from POS.", 401);

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("The MRP was not understood. Try again.", 400);
  const { code, scanId, ...data } = parsed.data;
  data.mrp = Math.round(data.mrp * 100) / 100;

  const outcome = await deliverLabel(pairing, code, scanId, data);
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
