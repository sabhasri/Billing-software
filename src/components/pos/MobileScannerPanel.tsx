"use client";

// The Mobile Scanner window on the POS: QR code to pair a phone, its status, and Disconnect.
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import type { LanAddress, PhoneStatus } from "./useMobileScanner";
import styles from "./mobileScanner.module.css";

const BASE_KEY = "bm_scanner_base";
const LOCAL = /(^|\/\/)(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/;

function savedBase() {
  try {
    return localStorage.getItem(BASE_KEY);
  } catch {
    return null;
  }
}

/** The address a phone should open. Not localhost: that is the phone itself. */
function firstBase() {
  const saved = savedBase();
  if (saved) return saved;
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (LOCAL.test(location.origin) && configured && !LOCAL.test(configured)) return configured;
  return location.origin;
}

/** "192.168.0.9:3000" is accepted too; http is assumed. */
const cleanBase = (value: string) => {
  let text = value.trim().replace(/\/+$/, "");
  if (text && !/^https?:\/\//i.test(text)) text = `http://${text}`;
  return /^https?:\/\/[^\s/]+(:\d+)?$/i.test(text) ? text : null;
};

const REASONS: Record<string, string> = {
  expired: "The code expired before a phone used it.",
  disconnected: "The phone was disconnected.",
  "signed-out": "You signed out of the POS.",
  replaced: "This POS screen was replaced by a newer one.",
};

function useCountdown(until: number | null) {
  const [left, setLeft] = useState(() => (until ? Math.max(0, until - Date.now()) : 0));
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, until - Date.now()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);
  return left;
}

export default function MobileScannerPanel({
  status, path, addresses, error, starting, onStart, onDisconnect, onClose,
}: {
  status: PhoneStatus | null;
  path: string | null;
  addresses: LanAddress[];
  error: string;
  starting: boolean;
  onStart: () => void;
  onDisconnect: () => void;
  onClose: () => void;
}) {
  const [base, setBase] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [qr, setQr] = useState("");
  const left = useCountdown(status?.state === "waiting" ? status.expiresAt : null);

  useEffect(() => setBase(firstBase()), []);

  // Nothing chosen yet and this page was opened as "localhost": use this computer's network address,
  // the secure one first. An earlier http choice for the same computer is moved to its secure address.
  useEffect(() => {
    if (!addresses.length) return;
    const saved = savedBase();
    if (!saved && LOCAL.test(firstBase())) return setBase(addresses[0].url);
    const host = (url: string) => {
      try {
        return new URL(url).hostname;
      } catch {
        return "";
      }
    };
    const upgrade = saved?.startsWith("http://") && addresses.find(a => a.secure && host(a.url) === host(saved));
    if (upgrade) setBase(upgrade.url);
  }, [addresses]);

  const link = path && base ? `${base}${path}` : "";
  useEffect(() => {
    if (!link) return setQr("");
    let current = true;
    import("qrcode")
      .then(lib => lib.toDataURL(link, { margin: 1, width: 300, errorCorrectionLevel: "M" }))
      .then(url => current && setQr(url))
      .catch(() => current && setQr(""));
    return () => {
      current = false;
    };
  }, [link]);

  const choose = (next: string) => {
    try {
      localStorage.setItem(BASE_KEY, next);
    } catch {}
    setBase(next);
    setEditing(false);
  };

  const saveBase = () => {
    const next = cleanBase(draft);
    if (next) choose(next);
  };

  const state = status?.state ?? "none";
  const minutes = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  const expired = state === "waiting" && !!status?.expiresAt && left === 0;
  const device = status?.device;

  return (
    <div className={styles.back} role="dialog" aria-label="Mobile Scanner">
      <div className={styles.panel}>
        <div className={styles.head}>
          Mobile Scanner
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className={styles.body}>
          {state === "none" && (
            <>
              <p><b>Use your phone as a wireless scanner.</b></p>
              <p className={styles.small}>
                The phone scans, and the product is added to this bill. You must be signed in as the same user on both.
              </p>
              <button type="button" className={styles.royal} onClick={onStart} disabled={starting}>
                {starting ? "Making code..." : "Show QR code"}
              </button>
            </>
          )}

          {state === "waiting" && !expired && (
            <>
              <span className={`${styles.badge} ${styles.wait}`}>● Waiting for phone</span>
              {qr ? <img className={styles.qr} src={qr} alt="QR code to pair a phone" /> : path ? <p className={styles.small}>Drawing code...</p> : null}
              {path ? (
                <>
                  <ol className={styles.steps}>
                    <li>Open your phone camera and scan this code.</li>
                    <li>Sign in with the same user.</li>
                    <li>Allow the camera and scan products.</li>
                  </ol>
                  <span className={styles.small}>Code works once. Expires in <b>{minutes}</b>.</span>
                </>
              ) : (
                <p className={styles.small}>This code can no longer be shown. Make a new one.</p>
              )}
              <button type="button" className={styles.btn} onClick={onStart} disabled={starting}>Make a new code</button>
            </>
          )}

          {(state === "connected" || state === "lost") && (
            <>
              <span className={`${styles.badge} ${state === "connected" ? styles.ok : styles.warn}`}>
                ● {state === "connected" ? "Connected" : "Phone not responding"}
              </span>
              <div className={styles.kv}>
                <span>Phone</span><span>{device?.name}</span>
                <span>Browser</span><span>{device?.browser}</span>
                <span>Connected</span><span>{device ? new Date(device.connectedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : ""}</span>
                <span>Scans</span><span>{status?.scans ?? 0}</span>
                <span>Last scan</span>
                <span>{status?.lastScan ? <>{status.lastScan.code}<br />{status.lastScan.message}</> : "None yet"}</span>
              </div>
              {state === "lost" && <p className={styles.small}>Scans are not added until the phone is back.</p>}
              <button type="button" className={`${styles.btn} ${styles.danger} ${styles.full}`} onClick={onDisconnect}>
                Disconnect Device
              </button>
            </>
          )}

          {(state === "closed" || expired) && (
            <>
              <span className={`${styles.badge} ${styles.bad}`}>● {expired || status?.reason === "expired" ? "Code expired" : "Disconnected"}</span>
              <p><b>{expired ? REASONS.expired : REASONS[status?.reason || "disconnected"]}</b></p>
              <p className={styles.small}>No scans can be added until you connect again.</p>
              <button type="button" className={`${styles.royal} ${styles.full}`} onClick={onStart} disabled={starting}>
                {starting ? "Making code..." : "Make a new code"}
              </button>
            </>
          )}

          {error && <p className={styles.error} role="alert">{error}</p>}
        </div>

        <div className={styles.foot}>
          {editing ? (
            <form onSubmit={e => { e.preventDefault(); saveBase(); }} className={styles.addr}>
              <input
                value={draft}
                onChange={e => setDraft(e.target.value)}
                placeholder="192.168.0.9:3000"
                aria-label="Address the phone opens"
                autoFocus
              />
              <button type="submit" className={styles.btn} disabled={!cleanBase(draft)}>Save</button>
            </form>
          ) : (
            <p className={styles.small}>
              Phone opens: <b>{base}</b>{" "}
              <button type="button" className={styles.link} onClick={() => { setDraft(base); setEditing(true); }}>Change</button>
            </p>
          )}
          {addresses.length > 1 && !editing && (
            <label className={styles.small}>
              Phone is on:{" "}
              <select value={addresses.some(a => a.url === base) ? base : ""} onChange={e => e.target.value && choose(e.target.value)}>
                <option value="" disabled>Choose network</option>
                {addresses.map(a => <option key={a.url} value={a.url}>{a.label} ({a.url.replace(/^https?:\/\//, "")})</option>)}
              </select>
            </label>
          )}
          {LOCAL.test(base) && (
            <p className={styles.warnText}>
              This address only works on this computer. Change it to this computer&apos;s network address, for example http://192.168.0.9:3000.
            </p>
          )}
          {!LOCAL.test(base) && base.startsWith("https://") && (
            <p className={styles.small}>
              <span className={`${styles.badge} ${styles.ok}`}>🔒 Secure — camera works</span>
            </p>
          )}
          {!LOCAL.test(base) && base.startsWith("http://") && (
            <p className={styles.small}>
              The phone camera needs https. Start the HTTPS door (phone-https) to get it. Until then you can type barcodes on the phone.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
