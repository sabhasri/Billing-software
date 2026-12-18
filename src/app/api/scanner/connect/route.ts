// Phone: trade the one-time code from the QR for a device key.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAuditLog } from "@/lib/audit";
import { parseUserAgent } from "@/lib/userAgent";
import { allow, connectPhone } from "@/lib/scanner/registry";
import { clientAddress, fail, scannerUser } from "@/lib/scanner/http";

export const dynamic = "force-dynamic";

const schema = z.object({ token: z.string().min(10).max(100) });

export async function POST(req: NextRequest) {
  const { user, error } = await scannerUser();
  if (error) return error;
  if (!allow(`connect:${user.id}`, 10, 60 * 1000) || !allow(`connect-ip:${clientAddress(req.headers)}`, 20, 60 * 1000)) {
    return fail("Too many tries. Wait a minute.", 429);
  }

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("This code has expired or was already used.", 400);

  const ua = parseUserAgent(req.headers.get("user-agent"));
  const result = connectPhone(parsed.data.token, user, { name: ua.device, browser: `${ua.browser} · ${ua.os}` });

  if ("problem" in result) {
    return result.problem === "other-user"
      ? fail(`Sign in as ${result.owner} to use this POS.`, 403)
      : fail("This code has expired or was already used.", 410);
  }

  await createAuditLog({
    userId: user.id,
    module: "POS",
    action: "Mobile Scanner Connected",
    description: `Phone scanner connected to POS (${ua.device}, ${ua.browser})`,
  });
  return NextResponse.json({ deviceKey: result.deviceKey, userName: user.name });
}
