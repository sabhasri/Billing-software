"use client";

import React, { useState } from "react";
import type { NamedValue, TrendPoint } from "@/lib/dashboard/types";

export const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
const short = (n: number) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `₹${Math.round(n / 1e3)}k` : `₹${Math.round(n)}`;

export function Card({ title, action, children, className = "" }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`bg-white border border-[#ECEBF5] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.05)] p-3 min-w-0 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
          {title && <h2 className="text-[11px] font-bold uppercase tracking-wide text-slate-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Minis({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mb-2">
      {items.map(([label, value]) => (
        <div key={label} className="bg-[#F7F6FC] rounded-lg px-2 py-1 min-w-0">
          <div className="text-[9px] text-slate-500 truncate" title={label}>{label}</div>
          <div className="text-[13.5px] font-extrabold text-slate-900 truncate">{value}</div>
        </div>
      ))}
    </div>
  );
}

/** One-colour horizontal bars, each directly labelled with its value. */
export function Bars({ items, format = money, empty }: { items: NamedValue[]; format?: (n: number) => string; empty: string }) {
  if (items.length === 0) return <p className="text-[10.5px] text-slate-400 py-1">{empty}</p>;
  const max = Math.max(...items.map(i => i.value), 1);
  return (
    <div className="space-y-1">
      {items.map((i, index) => (
        <div key={`${i.name}-${index}`} title={`${i.name}: ${format(i.value)}`}>
          <div className="flex justify-between gap-2 text-[11px] mb-0.5">
            <span className="truncate">{i.name}</span>
            <b className="text-slate-900 shrink-0">{format(i.value)}</b>
          </div>
          <div className="h-[6px] rounded bg-[#F1EFFA] overflow-hidden">
            <div className="h-full rounded-r bg-[#5636E8]" style={{ width: `${(i.value / max) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function Line({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0 text-[11.5px]">
      <span className="min-w-0 truncate">{left}</span>
      <span className="shrink-0">{right}</span>
    </div>
  );
}

export function Chip({ tone, children }: { tone: "good" | "warn" | "bad" | "info"; children: React.ReactNode }) {
  const tones = {
    good: "bg-emerald-50 text-emerald-700",
    warn: "bg-amber-50 text-amber-700",
    bad: "bg-rose-50 text-rose-700",
    info: "bg-slate-100 text-slate-600",
  };
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

/** Revenue for each period (solid) against the period before it (dashed), with hover details. */
export function TrendChart({ points }: { points: TrendPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  const W = 760, H = 190, L = 48, B = 18, T = 10;
  const n = points.length;
  const max = Math.max(...points.map(p => Math.max(p.revenue, p.previous)), 1) * 1.1;
  const step = (W - L - 6) / n;
  const x = (i: number) => L + step * i + step / 2;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const path = (pick: (p: TrendPoint) => number) => points.map((p, i) => `${i ? "L" : "M"}${x(i)} ${y(pick(p))}`).join("");
  const labelEvery = Math.max(1, Math.ceil(n / 10));
  const empty = points.every(p => p.revenue === 0 && p.previous === 0);
  const active = hover === null ? null : points[hover];

  return (
    <div>
      {empty ? (
        <div className="h-24 flex items-center justify-center text-xs text-slate-400">No sales in this period or the one before it.</div>
      ) : asTable ? (
        <div className="max-h-52 overflow-y-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-left text-slate-400">
                <th className="py-1">Period</th>
                <th className="py-1 text-right">Revenue</th>
                <th className="py-1 text-right">Bills</th>
                <th className="py-1 text-right">Previous</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1">{p.label}</td>
                  <td className="py-1 text-right font-bold">{money(p.revenue)}</td>
                  <td className="py-1 text-right">{p.bills}</td>
                  <td className="py-1 text-right text-slate-500">{money(p.previous)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Revenue compared with the previous period">
            {[0, 0.5, 1].map(f => (
              <g key={f}>
                <line x1={L} x2={W} y1={y(max * f)} y2={y(max * f)} stroke="#F1EFFA" />
                <text x={0} y={y(max * f) + 3} fontSize={10} fill="#94A3B8">{short(max * f)}</text>
              </g>
            ))}
            {n > 1 && <path d={`${path(p => p.revenue)}L${x(n - 1)} ${H - B}L${x(0)} ${H - B}Z`} fill="#5636E8" opacity={0.1} />}
            <path d={path(p => p.previous)} fill="none" stroke="#AEB9CC" strokeWidth={2} strokeDasharray="4 4" />
            <path d={path(p => p.revenue)} fill="none" stroke="#5636E8" strokeWidth={2} />
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} stroke="#CBD5E1" />}
            {points.map((p, i) => (
              <g key={i}>
                {(n <= 31 || hover === i) && <circle cx={x(i)} cy={y(p.revenue)} r={4} fill="#5636E8" stroke="#fff" strokeWidth={2} />}
                {i % labelEvery === 0 && (
                  <text x={x(i)} y={H - 4} textAnchor="middle" fontSize={10} fill="#94A3B8">{p.label}</text>
                )}
                <rect x={L + step * i} y={0} width={step} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            ))}
          </svg>
          {active && (
            <div
              className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg bg-[#17152D] text-white text-[11px] px-2.5 py-1.5 whitespace-nowrap shadow-lg"
              style={{ left: `${Math.min(88, Math.max(12, (x(hover!) / W) * 100))}%` }}
            >
              <b>{active.label}</b>
              <br />
              Revenue {money(active.revenue)} · {active.bills} bills
              <br />
              Previous {money(active.previous)}
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mt-1">
        <span className="flex gap-3">
          <span><i className="inline-block w-3.5 h-[3px] rounded bg-[#5636E8] align-middle mr-1" />This period</span>
          <span><i className="inline-block w-3.5 h-[3px] rounded bg-[#AEB9CC] align-middle mr-1" />Previous period</span>
        </span>
        {!empty && (
          <button onClick={() => setAsTable(v => !v)} className="font-bold text-[#5636E8]">
            {asTable ? "Show chart" : "Show table"}
          </button>
        )}
      </div>
    </div>
  );
}
