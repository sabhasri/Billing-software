// Phone: "am I still connected?" every few seconds, and the Disconnect button.
import { NextRequest, NextResponse } from "next/server";
import { createAuditLog } from "@/lib/audit";
import { DEVICE_KEY_HEADER, NO_STORE, fail, scannerUser } from "@/lib/scanner/http";
import { desktopSessionValid, disconnect, pairingForDevice, phoneSeen } from "@/lib/scanner/registry";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  const pairing = pairingForDevice(req.headers.get(DEVICE_KEY_HEADER), user.id);
  if (!pairing || pairing.state === "closed" || !(await desktopSessionValid(pairing))) {
    return fail("Disconnected from POS.", 410);
  }
  phoneSeen(pairing);
  return NextResponse.json(
    { state: pairing.state, posScreenOpen: !!pairing.desktop, userName: pairing.userName },
    { headers: NO_STORE }
  );
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  const pairing = pairingForDevice(req.headers.get(DEVICE_KEY_HEADER), user.id);
  if (pairing) {
    const device = pairing.device?.name;
    disconnect(pairing);
    await createAuditLog({
      userId: user.id,
      module: "POS",
      action: "Mobile Scanner Disconnected",
      description: `Phone scanner (${device || "phone"}) disconnected itself from POS`,
    });
  }
  return NextResponse.json({ success: true });
}
