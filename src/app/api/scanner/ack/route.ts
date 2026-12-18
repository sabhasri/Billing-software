// POS screen: tells the phone what it did with a scan (added, unknown item, busy...).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { acknowledge, getPairing } from "@/lib/scanner/registry";
import { fail, scannerUser } from "@/lib/scanner/http";

export const dynamic = "force-dynamic";

const schema = z.object({
  pairingId: z.string().min(3).max(40),
  scanId: z.string().min(6).max(80),
  status: z.enum(["added", "unsaved", "error", "busy"]),
  message: z.string().max(200),
});

export async function POST(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Not understood.", 400);

  const pairing = getPairing(parsed.data.pairingId, user.id);
  if (!pairing) return fail("This pairing has ended.", 404);
  acknowledge(pairing, parsed.data.scanId, { status: parsed.data.status, message: parsed.data.message });
  return NextResponse.json({ success: true });
}
