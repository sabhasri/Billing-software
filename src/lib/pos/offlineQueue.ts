// Offline billing support for the POS screen.
//
// When the browser has no connection to the server, a sale can't be POSTed to /api/sales the
// normal way. Rather than blocking the cashier, a sale attempted while offline (or one whose
// POST fails with a network error even though the UI thought it was online) is stored here, in
// the browser's own IndexedDB, and retried automatically once the connection comes back —
// using the exact same per-sale idempotency key the POS already generates for every checkout
// attempt (see BUG-006 in docs/audit/BUG_AND_ERROR_REPORT.md), so a sync that runs twice for
// the same queued sale can never create it twice.
//
// Deliberately NOT built here: a service worker / full offline app-shell. This module only
// keeps a *queue of not-yet-submitted sales* working while the already-loaded POS page stays
// open — it does not make BillMaster installable or make a full page reload work with no
// network. That's a materially larger, harder-to-verify undertaking and was out of scope for
// this pass; see the disclosed limitation in ENHANCEMENT_ROADMAP.md (P1-4).
//
// Also deliberately NOT built here: any guarantee against overselling while offline. A queued
// sale is created against whatever stock figures the browser last saw before going offline, so
// two offline sales for the last unit of something can both be queued. The existing stock check
// in SalesTransactionEngine.createSale still runs when each queued sale is actually submitted to
// the server during sync — so a genuine oversell is caught at that point (not silently allowed
// into the database) and the queued sale is marked "failed" for the cashier/owner to resolve
// manually, rather than retried forever or dropped silently.

const DB_NAME = "billmaster_offline_pos";
const DB_VERSION = 1;
const STORE_NAME = "queued_sales";

export interface QueuedSale {
  // Same value as the sale's own idempotencyKey — used as the IndexedDB key too, so re-queuing
  // (which should never happen, but costs nothing to guard) can't create a duplicate entry.
  id: string;
  createdAt: number;
  // The exact payload that would otherwise have gone straight to POST /api/sales.
  payload: any;
  // A small amount of display-only info so the "Offline Sales" panel doesn't need to re-derive
  // it from the payload every render.
  summary: { total: number; itemCount: number; customerName: string };
  status: "pending" | "failed";
  // Set only once status is "failed" — the server's own error message, so the cashier/owner
  // knows exactly why (e.g. "insufficient stock") rather than guessing.
  failureReason?: string;
}

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB is not available in this browser."));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open offline sales database."));
  });
}

export async function queueOfflineSale(sale: QueuedSale): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(sale);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to save offline sale."));
  });
  db.close();
}

export async function listQueuedSales(): Promise<QueuedSale[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openDb();
  const result = await new Promise<QueuedSale[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result as QueuedSale[]);
    req.onerror = () => reject(req.error || new Error("Failed to read offline sales."));
  });
  db.close();
  return result.sort((a, b) => a.createdAt - b.createdAt);
}

export async function removeQueuedSale(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to remove offline sale."));
  });
  db.close();
}

export async function updateQueuedSaleStatus(id: string, status: "pending" | "failed", failureReason?: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as QueuedSale | undefined;
      if (existing) {
        existing.status = status;
        existing.failureReason = failureReason;
        store.put(existing);
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Failed to update offline sale status."));
  });
  db.close();
}

/**
 * Submit every queued sale to the real server, one at a time (not in parallel — these should
 * post in the order they were made, and running them one at a time keeps the invoice-number
 * sequence in SalesTransactionEngine sane). A sale that succeeds is removed from the queue; one
 * that fails is marked "failed" with the server's error message and left in place rather than
 * retried in a loop — a repeated automatic retry of a genuinely-failing sale (e.g. insufficient
 * stock) would just hammer the server with the same rejected request forever.
 *
 * Returns how many synced successfully and how many newly failed, so the caller can show a
 * simple result without re-reading the whole queue itself.
 */
export async function syncQueuedSales(): Promise<{ synced: number; failed: number }> {
  if (!isIndexedDbAvailable()) return { synced: 0, failed: 0 };
  const queued = await listQueuedSales();
  let synced = 0;
  let failed = 0;

  for (const sale of queued) {
    if (sale.status === "failed") continue; // don't auto-retry a known failure
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sale.payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        await updateQueuedSaleStatus(sale.id, "failed", json.error || "Server rejected this sale.");
        failed++;
        continue;
      }
      await removeQueuedSale(sale.id);
      synced++;
    } catch (err: any) {
      // Still offline (or the server is unreachable) — leave it "pending" and stop; the
      // remaining queued sales would fail the same way right now.
      break;
    }
  }

  return { synced, failed };
}
