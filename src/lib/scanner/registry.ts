// Phone-as-scanner pairings. They live in this server's memory: they are short-lived, and
// pairing again takes a few seconds, so nothing needs to be saved in the database.
// Works for ONE server process. (Several servers would need a shared store instead.)
import { createHash, randomBytes } from "crypto";
import { prisma } from "@/lib/prisma";
import { cleanCode } from "@/lib/barcode/normalize";

export const TOKEN_LIFETIME_MS = 2 * 60 * 1000; // an unused code expires
export const PHONE_SILENT_MS = 30 * 1000; // no sign of the phone: shown as disconnected
export const PHONE_RECOVER_MS = 10 * 60 * 1000; // after this the phone must pair again
const DESKTOP_GONE_MS = 2 * 60 * 1000; // POS screen closed for this long: pairing ends
const ACK_WAIT_MS = 4000;
const SESSION_CHECK_MS = 15 * 1000;

export type PairingState = "waiting" | "connected" | "lost" | "closed";
export type CloseReason = "disconnected" | "expired" | "signed-out" | "replaced";

export interface ScanResult {
  status: "added" | "unsaved" | "error" | "busy" | "sent";
  message: string;
}

interface Channel {
  send: (event: string, data: unknown) => void;
  close: () => void;
}

interface RateWindow {
  at: number[];
}

interface Pairing {
  id: string;
  userId: string;
  userName: string;
  storeId: string;
  sessionId: string;
  tokenHash: string;
  tokenExpiresAt: number;
  keyHash: string | null;
  state: PairingState;
  closeReason?: CloseReason;
  device: { name: string; browser: string; connectedAt: number } | null;
  scans: number;
  lastScan: { code: string; message: string; at: number } | null;
  lastSeen: number;
  lostAt: number | null;
  desktop: Channel | null;
  desktopGoneAt: number | null;
  seenScans: Map<string, number>;
  waiting: Map<string, (result: ScanResult) => void>;
  sessionCheckedAt: number;
}

interface Store {
  pairings: Map<string, Pairing>;
  byToken: Map<string, string>;
  byKey: Map<string, string>;
  limits: Map<string, RateWindow>;
  timer?: NodeJS.Timeout;
}

// One copy for the whole server, also while the dev server reloads files.
const g = globalThis as unknown as { __bmScanner?: Store };
const store: Store = (g.__bmScanner ??= {
  pairings: new Map(),
  byToken: new Map(),
  byKey: new Map(),
  limits: new Map(),
});

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

/** Allows `max` actions per `perMs`. */
export function allow(key: string, max: number, perMs: number): boolean {
  const now = Date.now();
  const w = store.limits.get(key) ?? { at: [] };
  w.at = w.at.filter(t => now - t < perMs);
  if (w.at.length >= max) {
    store.limits.set(key, w);
    return false;
  }
  w.at.push(now);
  store.limits.set(key, w);
  return true;
}

function publicStatus(p: Pairing) {
  return {
    pairingId: p.id,
    state: p.state,
    reason: p.closeReason ?? null,
    expiresAt: p.state === "waiting" ? p.tokenExpiresAt : null,
    device: p.device,
    scans: p.scans,
    lastScan: p.lastScan,
  };
}

const tell = (p: Pairing) => p.desktop?.send("status", publicStatus(p));

function close(p: Pairing, reason: CloseReason) {
  if (p.state === "closed") return;
  console.log(`[scanner] pairing ${p.id} closed: ${reason} (scans: ${p.scans})`);
  p.state = "closed";
  p.closeReason = reason;
  store.byToken.delete(p.tokenHash);
  if (p.keyHash) store.byKey.delete(p.keyHash);
  for (const resolve of p.waiting.values()) resolve({ status: "error", message: "Disconnected from POS." });
  p.waiting.clear();
  tell(p);
  const channel = p.desktop;
  // Kept a little while, so the desktop and phone can read why it ended.
  setTimeout(() => {
    channel?.close();
    store.pairings.delete(p.id);
  }, 60 * 1000).unref?.();
}

function sweep() {
  const now = Date.now();
  for (const p of [...store.pairings.values()]) {
    if (p.state === "closed") continue;
    if (p.state === "waiting" && now > p.tokenExpiresAt) close(p, "expired");
    else if (p.state === "connected" && now - p.lastSeen > PHONE_SILENT_MS) {
      p.state = "lost";
      p.lostAt = now;
      tell(p);
    } else if (p.state === "lost" && p.lostAt && now - p.lostAt > PHONE_RECOVER_MS) close(p, "disconnected");
    if ((p.state as PairingState) !== "closed" && !p.desktop && p.desktopGoneAt && now - p.desktopGoneAt > DESKTOP_GONE_MS) {
      close(p, "disconnected");
    }
  }
  for (const [key, w] of store.limits) {
    w.at = w.at.filter(t => now - t < 60 * 1000);
    if (w.at.length === 0) store.limits.delete(key);
  }
}

if (!store.timer) {
  store.timer = setInterval(sweep, 5000);
  store.timer.unref?.();
}

export function getPairing(id: string, userId: string): Pairing | null {
  const p = store.pairings.get(id);
  return p && p.userId === userId ? p : null;
}

/** A user has one pairing at a time. Starting a new one ends the old one. */
export function createPairing(user: { id: string; name: string; storeId: string }, sessionId: string) {
  for (const old of store.pairings.values()) {
    if (old.userId === user.id && old.state !== "closed") close(old, "replaced");
  }
  const token = randomBytes(16).toString("base64url");
  const p: Pairing = {
    id: randomBytes(9).toString("base64url"),
    userId: user.id,
    userName: user.name,
    storeId: user.storeId,
    sessionId,
    tokenHash: sha(token),
    tokenExpiresAt: Date.now() + TOKEN_LIFETIME_MS,
    keyHash: null,
    state: "waiting",
    device: null,
    scans: 0,
    lastScan: null,
    lastSeen: Date.now(),
    lostAt: null,
    desktop: null,
    desktopGoneAt: Date.now(),
    seenScans: new Map(),
    waiting: new Map(),
    sessionCheckedAt: Date.now(),
  };
  store.pairings.set(p.id, p);
  store.byToken.set(p.tokenHash, p.id);
  console.log(`[scanner] pairing ${p.id} created`);
  return { pairing: p, token };
}

export function disconnect(p: Pairing) {
  close(p, "disconnected");
}

/** The POS screen listens here. Only the newest screen listens, so a scan is never added twice. */
export function attachDesktop(p: Pairing, channel: Channel) {
  p.desktop?.send("status", { ...publicStatus(p), reason: "replaced", state: "closed" });
  p.desktop?.close();
  p.desktop = channel;
  p.desktopGoneAt = null;
  tell(p);
}

export function detachDesktop(p: Pairing, channel: Channel) {
  if (p.desktop !== channel) return;
  p.desktop = null;
  p.desktopGoneAt = Date.now();
}

export type ConnectProblem = "invalid" | "other-user";

/** Uses up the one-time code and gives the phone its device key. */
export function connectPhone(
  token: string,
  user: { id: string },
  device: { name: string; browser: string }
): { problem: ConnectProblem; owner?: string } | { pairing: Pairing; deviceKey: string } {
  const id = store.byToken.get(sha(token));
  const p = id ? store.pairings.get(id) : undefined;
  if (!p || p.state !== "waiting" || Date.now() > p.tokenExpiresAt) return { problem: "invalid" };
  if (p.userId !== user.id) return { problem: "other-user", owner: p.userName };

  const deviceKey = randomBytes(32).toString("base64url");
  store.byToken.delete(p.tokenHash); // single use
  p.keyHash = sha(deviceKey);
  store.byKey.set(p.keyHash, p.id);
  p.state = "connected";
  console.log(`[scanner] pairing ${p.id} connected (${device.name})`);
  p.device = { ...device, connectedAt: Date.now() };
  p.lastSeen = Date.now();
  tell(p);
  return { pairing: p, deviceKey };
}

/** The pairing this phone is allowed to use, or null. */
export function pairingForDevice(deviceKey: string | null, userId: string): Pairing | null {
  if (!deviceKey) return null;
  const id = store.byKey.get(sha(deviceKey));
  const p = id ? store.pairings.get(id) : undefined;
  return p && p.userId === userId ? p : null;
}

/** Every sign of life from the phone. A phone that was lost comes back to Connected. */
export function phoneSeen(p: Pairing) {
  p.lastSeen = Date.now();
  if (p.state === "lost") {
    p.state = "connected";
    p.lostAt = null;
    tell(p);
  }
}

/** The desktop sign-in this pairing was made from must still be valid. */
export async function desktopSessionValid(p: Pairing): Promise<boolean> {
  if (Date.now() - p.sessionCheckedAt < SESSION_CHECK_MS) return true;
  const session = await prisma.session.findUnique({ where: { id: p.sessionId } });
  if (!session || session.isRevoked || session.expiresAt < new Date()) {
    close(p, "signed-out");
    return false;
  }
  p.sessionCheckedAt = Date.now();
  return true;
}

export type ScanProblem = "not-connected" | "screen-closed" | "bad-code" | "slow-down" | "duplicate";

/** Sends one scanned code to the POS screen and waits briefly for what the POS did with it. */
export async function deliverScan(
  p: Pairing,
  rawCode: string,
  scanId: string
): Promise<{ problem: ScanProblem } | { result: ScanResult }> {
  if (p.state !== "connected" && p.state !== "lost") return { problem: "not-connected" };
  if (!p.desktop) return { problem: "screen-closed" };
  // Only the text of the code is used. Anything else a phone sends is ignored.
  const code = cleanCode(rawCode);
  if (!code) return { problem: "bad-code" };
  if (!allow(`scan:${p.id}`, 40, 10 * 1000)) return { problem: "slow-down" };

  const now = Date.now();
  for (const [id, at] of p.seenScans) if (now - at > 60 * 1000) p.seenScans.delete(id);
  if (p.seenScans.has(scanId)) return { problem: "duplicate" };
  p.seenScans.set(scanId, now);

  phoneSeen(p);
  p.scans += 1;
  p.lastScan = { code, message: "Sent to POS", at: now };

  const answer = new Promise<ScanResult>(resolve => {
    p.waiting.set(scanId, resolve);
    setTimeout(() => {
      if (p.waiting.delete(scanId)) resolve({ status: "sent", message: "Sent to POS" });
    }, ACK_WAIT_MS);
  });
  p.desktop.send("scan", { scanId, code });
  const result = await answer;
  if (p.lastScan?.code === code) p.lastScan.message = result.message;
  tell(p);
  return { result };
}

/** The POS screen says what it did with a scan. */
export function acknowledge(p: Pairing, scanId: string, result: ScanResult) {
  const resolve = p.waiting.get(scanId);
  if (!resolve) return false;
  p.waiting.delete(scanId);
  resolve(result);
  return true;
}

export { publicStatus };

/** What the phone read from a printed label. Only these few values are accepted; the picture never reaches here. */
export interface LabelData {
  mrp: number;
  source: "ocr" | "typed";
  certainty: "high" | "medium" | "low" | "typed";
  text: string;
  packSize: string | null;
}

/** Sends the MRP read from a label to the POS screen, for the unknown item with this barcode. */
export async function deliverLabel(
  p: Pairing,
  rawCode: string,
  scanId: string,
  data: LabelData
): Promise<{ problem: ScanProblem } | { result: ScanResult }> {
  if (p.state !== "connected" && p.state !== "lost") return { problem: "not-connected" };
  if (!p.desktop) return { problem: "screen-closed" };
  const code = cleanCode(rawCode);
  if (!code) return { problem: "bad-code" };
  if (!allow(`label:${p.id}`, 10, 60 * 1000)) return { problem: "slow-down" };

  const now = Date.now();
  if (p.seenScans.has(scanId)) return { problem: "duplicate" };
  p.seenScans.set(scanId, now);
  phoneSeen(p);

  const answer = new Promise<ScanResult>(resolve => {
    p.waiting.set(scanId, resolve);
    setTimeout(() => {
      if (p.waiting.delete(scanId)) resolve({ status: "sent", message: "Sent to POS" });
    }, ACK_WAIT_MS);
  });
  p.desktop.send("label", { scanId, code, ...data });
  return { result: await answer };
}
