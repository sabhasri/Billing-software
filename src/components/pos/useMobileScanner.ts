"use client";

// POS screen side of the phone scanner: starts a pairing, listens for the phone, and hands each
// scanned code to the normal scan handling.
import { useCallback, useEffect, useRef, useState } from "react";
import { perfNow, perfSample } from "@/lib/perf";

export interface PhoneStatus {
  pairingId: string;
  state: "waiting" | "connected" | "lost" | "closed";
  reason: "disconnected" | "expired" | "signed-out" | "replaced" | null;
  expiresAt: number | null;
  device: { name: string; browser: string; connectedAt: number } | null;
  scans: number;
  lastScan: { code: string; message: string; at: number } | null;
}

export interface PhoneScanResult {
  status: "added" | "unsaved" | "error" | "busy";
  message: string;
}

export interface LanAddress {
  label: string;
  url: string;
  secure?: boolean;
}

const KEY = "bm_scanner_pairing";

export function useMobileScanner(options: {
  /** Called for each code from the phone. Must say what happened. */
  onScan: (code: string) => Promise<PhoneScanResult>;
  /** Called when the phone sends an MRP read from a label. */
  onLabel: (code: string, data: { mrp: number; source: "ocr" | "typed" }) => PhoneScanResult;
  /** True while a window is open on the POS, so a scan cannot be added. */
  busy: () => boolean;
}) {
  const latest = useRef(options);
  latest.current = options;

  const [status, setStatus] = useState<PhoneStatus | null>(null);
  const [path, setPath] = useState<string | null>(null); // the one-time link, kept only here
  const [addresses, setAddresses] = useState<LanAddress[]>([]);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  const source = useRef<EventSource | null>(null);
  const pairingId = useRef<string | null>(null);
  const leaving = useRef(false);
  // Scans already handled, so a repeated delivery (after a reconnect) can never add an item twice.
  const handled = useRef(new Set<string>());

  const listen = useCallback((id: string, attempt = 0) => {
    source.current?.close();
    pairingId.current = id;
    const events = new EventSource(`/api/scanner/events?pairingId=${encodeURIComponent(id)}`);
    source.current = events;
    events.onopen = () => {
      attempt = 0;
    };

    events.addEventListener("status", e => {
      const next = JSON.parse((e as MessageEvent).data) as PhoneStatus;
      setStatus(next);
      if (next.state !== "waiting") setPath(null);
      if (next.state === "closed") {
        events.close();
        source.current = null;
        sessionStorage.removeItem(KEY);
      }
    });

    events.addEventListener("scan", async e => {
      const { scanId, code } = JSON.parse((e as MessageEvent).data) as { scanId: string; code: string };
      if (handled.current.has(scanId)) return;
      handled.current.add(scanId);
      if (handled.current.size > 200) handled.current.delete(handled.current.values().next().value as string);
      const tHandle = perfNow();
      const result: PhoneScanResult = latest.current.busy()
        ? { status: "busy", message: "POS is busy. Close the open window and scan again." }
        : await latest.current.onScan(code);
      perfSample("phone scan: POS handled it", tHandle);
      const tAck = perfNow();
      fetch("/api/scanner/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairingId: id, scanId, status: result.status, message: result.message.slice(0, 200) }),
      })
        .catch(() => {})
        .finally(() => perfSample("phone scan: answer sent back to phone", tAck));
    });

    events.addEventListener("label", e => {
      const { scanId, code, mrp, source: how } = JSON.parse((e as MessageEvent).data) as {
        scanId: string; code: string; mrp: number; source: "ocr" | "typed";
      };
      const valid = typeof mrp === "number" && mrp > 0 && mrp <= 1_000_000 && (how === "ocr" || how === "typed");
      const result: PhoneScanResult = !valid
        ? { status: "error", message: "The MRP was not understood." }
        : latest.current.busy()
        ? { status: "busy", message: "POS is busy. Close the open window and try again." }
        : latest.current.onLabel(String(code), { mrp, source: how });
      fetch("/api/scanner/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairingId: id, scanId, status: result.status, message: result.message.slice(0, 200) }),
      }).catch(() => {});
    });

    events.onerror = () => {
      // A page that is being closed or reloaded also reports an error. That is not the end of the pairing.
      if (leaving.current || source.current !== events) return;
      // While the browser is retrying by itself there is nothing to do.
      if (events.readyState !== EventSource.CLOSED) return;
      // It gave up: try again a few times. A pairing that has ended answers "not found" every time.
      if (attempt < 5) {
        setTimeout(() => {
          if (!leaving.current && source.current === events) listen(id, attempt + 1);
        }, 1500 * (attempt + 1));
        return;
      }
      source.current = null;
      sessionStorage.removeItem(KEY);
      setStatus(prev => (prev && prev.state !== "closed" ? { ...prev, state: "closed", reason: "disconnected" } : prev));
    };
  }, []);

  useEffect(() => {
    const leave = () => {
      leaving.current = true;
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("beforeunload", leave);
    };
  }, []);

  // After a page reload the same pairing carries on.
  useEffect(() => {
    const saved = sessionStorage.getItem(KEY);
    if (saved) listen(saved);
    return () => source.current?.close();
  }, [listen]);

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const res = await fetch("/api/scanner/pair", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Could not make a code.");
      sessionStorage.setItem(KEY, json.pairingId);
      setPath(json.path);
      setAddresses(json.addresses ?? []);
      setStatus(json);
      listen(json.pairingId);
    } catch (err: any) {
      setError(err.message || "Could not make a code.");
    } finally {
      setStarting(false);
    }
  };

  const disconnect = async () => {
    const id = pairingId.current;
    if (id) await fetch(`/api/scanner/pair?pairingId=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
    source.current?.close();
    source.current = null;
    sessionStorage.removeItem(KEY);
    setPath(null);
    setStatus(prev => (prev ? { ...prev, state: "closed", reason: "disconnected" } : prev));
  };

  return { status, path, addresses, error, starting, start, disconnect };
}
