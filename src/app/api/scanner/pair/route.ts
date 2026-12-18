// POS screen: start a pairing (one-time code for the QR) or end it.
import { NextRequest, NextResponse } from "next/server";
import { createAuditLog } from "@/lib/audit";
import { allow, createPairing, disconnect, getPairing, publicStatus } from "@/lib/scanner/registry";
import { fail, lanAddresses, scannerUser } from "@/lib/scanner/http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  if (!user.sessionId) return fail("Please sign in again.", 401);
  if (!allow(`pair:${user.id}`, 5, 60 * 1000)) return fail("Too many new codes. Wait a minute.", 429);

  const { pairing, token } = createPairing({ id: user.id, name: user.name, storeId: user.storeId }, user.sessionId);
  return NextResponse.json({
    ...publicStatus(pairing),
    // The one-time code appears here once. It is kept only as a hash.
    path: `/scan/${token}`,
    // Where a phone on the same network can reach this computer.
    addresses: await lanAddresses(req),
  });
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  const pairing = getPairing(req.nextUrl.searchParams.get("pairingId") || "", user.id);
  if (!pairing) return NextResponse.json({ success: true });

  const device = pairing.device?.name;
  disconnect(pairing);
  if (device) {
    await createAuditLog({
      userId: user.id,
      module: "POS",
      action: "Mobile Scanner Disconnected",
      description: `Disconnected phone scanner (${device}) from POS`,
    });
  }
  return NextResponse.json({ success: true });
}
