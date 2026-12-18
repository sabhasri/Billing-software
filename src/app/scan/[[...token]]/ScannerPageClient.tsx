"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CameraScanner from "@/components/pos/CameraScanner";
import LabelScanner, { type LabelResult } from "@/components/pos/LabelScanner";
import PerfPanel from "@/components/PerfPanel";
import { perfNow, perfOn, perfSample, setPerf } from "@/lib/perf";
import styles from "./scan.module.css";

const KEY = "bm_scanner_device";
const HEART_MS = 8000;

type View = "starting" | "confirm" | "scanning" | "closed" | "idle";
interface Last {
  code: string;
  state: "sending" | "added" | "unsaved" | "error" | "busy" | "sent" | "duplicate";
  message: string;
}

function newId() {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const tokenFrom = (text: string) => text.match(/\/scan\/([A-Za-z0-9_-]{16,})/)?.[1] ?? null;

export default function ScannerPageClient({ token }: { token: string | null }) {
  const [view, setView] = useState<View>("starting");
  const [me, setMe] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const [last, setLast] = useState<Last | null>(null);
  const [typed, setTyped] = useState("");
  const [readingQr, setReadingQr] = useState(false);
  const [labelOpen, setLabelOpen] = useState(false);
  const [labelNote, setLabelNote] = useState<{ ok: boolean; text: string } | null>(null);
  const deviceKey = useRef<string | null>(null);

  const headers = useCallback(
    (): Record<string, string> => ({ "Content-Type": "application/json", "x-scanner-key": deviceKey.current || "" }),
    []
  );

  const closed = useCallback((text: string) => {
    deviceKey.current = null;
    try {
      sessionStorage.removeItem(KEY);
    } catch {}
    setMessage(text);
    setView("closed");
  }, []);

  const connect = useCallback(
    async (code: string) => {
      setBusy(true);
      setReadingQr(false);
      try {
        const res = await fetch("/api/scanner/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: code }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) return closed(json.error || "Could not connect.");
        deviceKey.current = json.deviceKey;
        try {
          sessionStorage.setItem(KEY, json.deviceKey);
        } catch {}
        // The one-time code must not stay in the address bar or the history.
        window.history.replaceState(null, "", "/scan");
        setMessage("");
        setView("scanning");
      } catch {
        closed("No connection. Check the network and scan the QR code again.");
      } finally {
        setBusy(false);
      }
    },
    [closed]
  );

  // First look: who is signed in, and is an earlier pairing still alive (page reload)?
  useEffect(() => {
    let current = true;
    (async () => {
      try {
        const res = await fetch("/api/auth/me");
        if (res.ok && current) setMe((await res.json()).name || "");
      } catch {}
      let saved: string | null = null;
      try {
        saved = sessionStorage.getItem(KEY);
      } catch {}
      if (saved) {
        deviceKey.current = saved;
        try {
          const res = await fetch("/api/scanner/device", { headers: headers(), cache: "no-store" });
          if (current && res.ok) return setView("scanning");
          if (!current) return;
        } catch {}
        deviceKey.current = null;
        try {
          sessionStorage.removeItem(KEY);
        } catch {}
      }
      if (current) setView(token ? "confirm" : "idle");
    })();
    return () => {
      current = false;
    };
  }, [token, headers]);

  // While scanning, ask every few seconds whether the POS still holds the connection.
  useEffect(() => {
    if (view !== "scanning") return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/scanner/device", { headers: headers(), cache: "no-store" });
        if (res.status === 401 || res.status === 410 || res.status === 403) return closed("Disconnected from POS.");
        setOffline(!res.ok);
      } catch {
        setOffline(true);
      }
    }, HEART_MS);
    return () => clearInterval(timer);
  }, [view, headers, closed]);

  const send = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      setLast({ code, state: "sending", message: "Sending..." });
      const tSend = perfNow();
      try {
        const res = await fetch("/api/scanner/scan", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ code, scanId: newId() }),
        });
        const json = await res.json().catch(() => ({}));
        perfSample("phone: sent to POS and answered (whole trip)", tSend);
        setOffline(false);
        if (res.status === 401) return closed("Disconnected from POS.");
        if (!res.ok) return setLast({ code, state: "error", message: json.error || "This scan was not added." });
        navigator.vibrate?.(60);
        setLast({ code, state: json.status, message: json.message });
        setLabelNote(null);
      } catch {
        // Not kept for later: it could land on a different customer's bill.
        setOffline(true);
        setLast({ code, state: "error", message: "No connection. This scan was not sent." });
      }
    },
    [headers, closed]
  );

  /** The MRP read from the label on this phone. Only the number and a short text line are sent, never the picture. */
  const sendLabel = useCallback(
    async (code: string, result: LabelResult) => {
      setLabelOpen(false);
      setLabelNote({ ok: true, text: "Sending MRP..." });
      try {
        const res = await fetch("/api/scanner/label", {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            code,
            scanId: newId(),
            mrp: result.mrp,
            source: result.source,
            certainty: result.certainty,
            text: result.text,
            packSize: result.packSize,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (res.status === 401) return closed("Disconnected from POS.");
        if (!res.ok) return setLabelNote({ ok: false, text: json.error || "The MRP was not added." });
        navigator.vibrate?.(60);
        setLabelNote({ ok: json.status !== "error" && json.status !== "busy", text: json.message });
      } catch {
        setLabelNote({ ok: false, text: "No connection. The MRP was not sent." });
      }
    },
    [headers, closed]
  );

  // Tap the title 5 times to show or hide the timing panel.
  const taps = useRef<number[]>([]);
  const tapTitle = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter(t => now - t < 2500), now];
    if (taps.current.length >= 5) {
      taps.current = [];
      setPerf(!perfOn());
    }
  };

  const leave = async () => {
    try {
      await fetch("/api/scanner/device", { method: "DELETE", headers: headers() });
    } catch {}
    closed("Disconnected from POS.");
  };

  const readPairingQr = (text: string) => {
    const found = tokenFrom(text);
    if (found) connect(found);
    else setMessage("That is not a BillMaster pairing code.");
  };

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <b onClick={tapTitle}>BillMaster Scanner</b>
        {view === "scanning" && (
          <button type="button" className={styles.small} onClick={leave}>Disconnect</button>
        )}
      </header>

      {view === "starting" && <p className={styles.note}>Checking...</p>}

      {view === "confirm" && token && (
        <section className={styles.center}>
          <b>Connect this phone to your POS?</b>
          <p className={styles.note}>
            {me ? `Signed in as ${me}. ` : ""}Products you scan will be added to the bill open on your POS screen.
          </p>
          <button type="button" className={styles.royal} disabled={busy} onClick={() => connect(token)}>
            {busy ? "Connecting..." : "Connect"}
          </button>
        </section>
      )}

      {(view === "idle" || view === "closed") && !readingQr && (
        <section className={styles.center}>
          {view === "closed" && <div className={`${styles.status} ${styles.off}`}>● Not connected</div>}
          <b>{view === "closed" ? message || "Disconnected from POS." : "Connect this phone to your POS"}</b>
          <p className={styles.note}>
            On the POS screen press Mobile Scanner, then scan the QR code with your phone camera. If this phone is
            already open, you can scan it here.
          </p>
          <button type="button" className={styles.royal} onClick={() => { setMessage(""); setReadingQr(true); }}>
            Scan the pairing QR
          </button>
        </section>
      )}

      {(view === "idle" || view === "closed") && readingQr && (
        <section className={styles.center}>
          <b>Point the camera at the QR code on the POS screen</b>
          <CameraScanner inline doneText="" onClose={() => setReadingQr(false)} onScan={readPairingQr} />
          {message && <p className={styles.error} role="alert">{message}</p>}
          <button type="button" className={styles.btn} onClick={() => setReadingQr(false)}>Cancel</button>
        </section>
      )}

      {view === "scanning" && (
        <>
          <div className={`${styles.status} ${offline ? styles.off : ""}`} role="status">
            {offline ? "● No connection. Scans are not sent." : `● Connected to POS${me ? ` · ${me}` : ""}`}
          </div>
          {!labelOpen && (
            <CameraScanner inline doneText="" onClose={() => {}} onScan={send} startText="Start Scanner" stopText="Stop Scanner" />
          )}

          <section className={styles.last} aria-live="polite">
            <span className={styles.note}>Last scanned</span>
            {last ? (
              <>
                <b className={styles.code}>{last.code}</b>
                <span className={`${styles.pill} ${styles[last.state] || ""}`}>
                  {last.state === "added" ? "✓ " : ""}{last.message}
                </span>
                {last.state === "unsaved" && (
                  <button type="button" className={styles.btn} onClick={() => setLabelOpen(true)}>
                    📷 Scan label for MRP
                  </button>
                )}
                {labelNote && (
                  <span className={styles.note} role="status" style={{ color: labelNote.ok ? undefined : "#c42b4a", fontWeight: 700 }}>
                    {labelNote.text}
                  </span>
                )}
              </>
            ) : (
              <span className={styles.note}>Nothing yet</span>
            )}
          </section>

          <form
            className={styles.manual}
            onSubmit={e => {
              e.preventDefault();
              send(typed);
              setTyped("");
            }}
          >
            <input
              value={typed}
              onChange={e => setTyped(e.target.value)}
              placeholder="Type barcode number"
              aria-label="Type barcode number"
              inputMode="text"
              autoComplete="off"
            />
            <button type="submit" className={styles.btn} disabled={!typed.trim()}>Send</button>
          </form>
        </>
      )}
      <PerfPanel />

      {labelOpen && last && (
        <LabelScanner onCancel={() => setLabelOpen(false)} onDone={result => sendLabel(last.code, result)} />
      )}
    </main>
  );
}
