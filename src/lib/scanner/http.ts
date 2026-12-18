import { connect } from "net";
import { networkInterfaces } from "os";
import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { hasPermission } from "@/lib/permissions";

export const DEVICE_KEY_HEADER = "x-scanner-key";

/** The signed-in user, who must be allowed to bill. Both the POS screen and the phone use this. */
export async function scannerUser() {
  const user = await getCurrentUser();
  if (!user) return { error: fail("Please sign in.", 401) };
  if (!(await hasPermission("billing.create"))) return { error: fail("Your login cannot make bills.", 403) };
  return { user };
}

// Answers must never be kept by the browser: a stale "disconnected" answer would be replayed.
export const NO_STORE = { "Cache-Control": "no-store" };

export function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: NO_STORE });
}

export interface LanAddress {
  label: string;
  url: string;
  /** https through the HTTPS door: the phone camera works only on these. */
  secure?: boolean;
}

const DOOR_PORT = Number(process.env.HTTPS_DOOR_PORT) || 3443;

/** Is the HTTPS door (scripts/https-door.js) running on this computer? */
function doorIsUp(): Promise<boolean> {
  return new Promise(resolve => {
    const socket = connect({ port: DOOR_PORT, host: "127.0.0.1" });
    const done = (up: boolean) => {
      socket.destroy();
      resolve(up);
    };
    socket.setTimeout(300, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

const VIRTUAL = /vethernet|vmware|virtualbox|hyper-v|wsl|docker|loopback|bluetooth|tailscale|zerotier/i;
const PRIVATE = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;

/**
 * The addresses of this computer on the local network, so a phone on the same Wi-Fi can open the POS.
 * Wi-Fi comes first. Only shown to a signed-in user who is allowed to bill.
 */
export async function lanAddresses(req: NextRequest): Promise<LanAddress[]> {
  const port = req.nextUrl.port;
  const found: { label: string; ip: string }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    if (VIRTUAL.test(name)) continue;
    for (const item of list ?? []) {
      if (item.family === "IPv4" && !item.internal && PRIVATE.test(item.address)) found.push({ label: name, ip: item.address });
    }
  }
  found.sort((a, b) => Number(/wi-?fi|wlan/i.test(b.label)) - Number(/wi-?fi|wlan/i.test(a.label)));

  const plain = found.map(({ label, ip }) => ({ label, url: `http://${ip}${port ? `:${port}` : ""}` }));
  // Secure addresses come first, when the HTTPS door is running.
  const secure = (await doorIsUp())
    ? found.map(({ label, ip }) => ({ label: `${label}, secure`, url: `https://${ip}:${DOOR_PORT}`, secure: true }))
    : [];
  return [...secure, ...plain];
}

export function clientAddress(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
}
