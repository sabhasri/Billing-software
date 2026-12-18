"use client";

// Shows the scanner timings on screen. Appears only when timing is switched on (see lib/perf.ts).
import { useEffect, useState, useSyncExternalStore } from "react";
import { perfClear, perfFacts, perfOn, perfReport, perfRows, perfSubscribe, perfVersion, setPerf } from "@/lib/perf";

const fmt = (n: number) => (n >= 100 ? n.toFixed(0) : n.toFixed(1));

export default function PerfPanel() {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(true);
  const [note, setNote] = useState("");
  useEffect(() => setMounted(true), []);
  useSyncExternalStore(perfSubscribe, perfVersion, () => 0);

  if (!mounted || !perfOn()) return null;

  const copy = async () => {
    const text = perfReport();
    try {
      await navigator.clipboard.writeText(text);
      setNote("Copied");
    } catch {
      // Plain http pages cannot use the clipboard: fall back to a hidden text box.
      const box = document.createElement("textarea");
      box.value = text;
      document.body.appendChild(box);
      box.select();
      setNote(document.execCommand("copy") ? "Copied" : "Could not copy");
      box.remove();
    }
    setTimeout(() => setNote(""), 2000);
  };

  const rows = perfRows();
  const button = { padding: "3px 8px", border: "1px solid #5636e8", borderRadius: 6, background: "#fff", color: "#3b1a9e", fontSize: 11, fontWeight: 700 } as const;

  return (
    <div
      style={{
        position: "fixed", left: 6, bottom: 6, zIndex: 95, maxWidth: "min(460px, calc(100vw - 12px))", maxHeight: "45vh",
        overflow: "auto", padding: 8, borderRadius: 10, background: "rgb(27 24 56 / 0.94)", color: "#fff",
        font: "11px/1.35 Consolas, monospace", boxShadow: "0 4px 18px rgb(0 0 0 / 0.3)",
      }}
      aria-label="Scanner timings"
    >
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <b style={{ flex: 1 }}>Scanner timings (ms)</b>
        {note && <span>{note}</span>}
        <button type="button" style={button} onClick={() => setOpen(v => !v)}>{open ? "Hide" : "Show"}</button>
        <button type="button" style={button} onClick={copy}>Copy</button>
        <button type="button" style={button} onClick={perfClear}>Clear</button>
        <button type="button" style={button} onClick={() => setPerf(false)}>Turn off</button>
      </div>
      {open && (
        <>
          {perfFacts().map(([k, v]) => (
            <div key={k} style={{ opacity: 0.85 }}>{k}: {v}</div>
          ))}
          {rows.length === 0 && <div style={{ opacity: 0.7 }}>Nothing measured yet. Start the camera or scan.</div>}
          {rows.length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 4 }}>
              <thead>
                <tr style={{ textAlign: "left", opacity: 0.7 }}>
                  <th>what</th><th>tries</th><th>median</th><th>min</th><th>max</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.kind} style={{ borderTop: "1px solid rgb(255 255 255 / 0.15)" }}>
                    <td style={{ paddingRight: 6 }}>{r.kind}</td>
                    <td>{r.count}</td><td><b>{fmt(r.median)}</b></td><td>{fmt(r.min)}</td><td>{fmt(r.max)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
