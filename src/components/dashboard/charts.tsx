"use client";

import React, { useEffect, useRef, useState } from "react";
import type { NamedValue, TrendPoint } from "@/lib/dashboard/types";
import { money } from "./parts";
import styles from "./cinematic.module.css";

type Point = [number, number];

/** Smooth line through the points. The curve never rises above or dips below the real values. */
function curve(points: Point[]) {
  return points.reduce((d, [x, y], i) => {
    if (i === 0) return `M${x},${y}`;
    const [px, py] = points[i - 1];
    const mid = (px + x) / 2;
    return `${d}C${mid},${py} ${mid},${y} ${x},${y}`;
  }, "");
}

const short = (n: number) =>
  n >= 1e7 ? `${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : `${Math.round(n)}`;

/** Small trend shape under a KPI figure, drawn only from real values. */
export function Sparkline({ values, color, id }: { values: number[]; color: string; id: string }) {
  if (values.length < 2 || values.every(v => v === 0)) return null;
  const max = Math.max(...values);
  const points = values.map((v, i): Point => [(i * 300) / (values.length - 1), 34 - (v / max) * 28]);
  return (
    <svg className={styles.wave} viewBox="0 0 300 36" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.45" />
          <stop offset="1" stopColor={color} stopOpacity="0.08" />
        </linearGradient>
      </defs>
      <path d={`${curve(points)}L300,36L0,36Z`} fill={`url(#${id})`} />
    </svg>
  );
}

/** Sales as a filled line, with invoiced purchases as a second line when they are available. */
export function SalesOverviewChart({
  points,
  purchases,
  showSales,
  showPurchases,
}: {
  points: TrendPoint[];
  /** One entry per point; null where there is no purchase figure for that month. */
  purchases: (number | null)[] | null;
  showSales: boolean;
  showPurchases: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { w: W, h: H } = size;
  const L = 36, B = 16, T = 12, R = 8;
  const n = points.length;
  const max = Math.max(...points.map(p => p.revenue), ...(purchases?.map(v => v ?? 0) ?? []), 1) * 1.1;
  const x = (i: number) => (n > 1 ? L + (i * (W - L - R)) / (n - 1) : (L + W - R) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((W - L) / 46))));
  const sales = points.map((p, i): Point => [x(i), y(p.revenue)]);
  const bought = (purchases ?? []).map((v, i) => (v === null ? null : ([x(i), y(v)] as Point))).filter((p): p is Point => p !== null);
  const active = hover !== null ? points[hover] : null;
  const activeBought = hover !== null ? purchases?.[hover] : null;

  return (
    <div ref={box} className={styles.chart} onMouseLeave={() => setHover(null)}>
      {W > 0 && H > 0 && (
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sales over time">
          <defs>
            <linearGradient id="salesArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.45" />
              <stop offset="1" stopColor="#8B5CF6" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {[0, 0.25, 0.5, 0.75, 1].map(f => (
            <g key={f}>
              <line x1={L} x2={W - R} y1={y(max * f)} y2={y(max * f)} stroke="#EFEDF8" />
              <text x={0} y={y(max * f) + 3} fontSize={10} fill="#6E6E85">{short(max * f)}</text>
            </g>
          ))}
          {points.map((p, i) =>
            i % every === 0 ? (
              <text key={i} x={x(i)} y={H - 3} fontSize={10} fill="#6E6E85" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>
                {p.label}
              </text>
            ) : null
          )}
          {showPurchases && bought.length > 0 && (
            <g className={styles.draw}>
              <path d={curve(bought)} fill="none" stroke="#38A8F5" strokeWidth={2.2} />
              {bought.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={3} fill="#fff" stroke="#38A8F5" strokeWidth={1.8} />)}
            </g>
          )}
          {showSales && sales.length > 0 && (
            <g className={styles.draw}>
              {n > 1 && <path d={`${curve(sales)}L${x(n - 1)},${H - B}L${x(0)},${H - B}Z`} fill="url(#salesArea)" />}
              <path d={curve(sales)} fill="none" stroke="#5636E8" strokeWidth={2.2} />
              {(n <= 31 ? sales : []).map(([px, py], i) => <circle key={i} cx={px} cy={py} r={3} fill="#fff" stroke="#5636E8" strokeWidth={1.8} />)}
            </g>
          )}
          {points.map((_, i) => (
            <rect key={i} x={x(i) - (W - L) / n / 2} y={0} width={(W - L) / n} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
      )}
      {active && W > 0 && (
        <div className={styles.tip} style={{ left: Math.min(W - 80, Math.max(80, x(hover!))), top: Math.max(24, y(active.revenue)) }}>
          {active.label} · {money(active.revenue)} · {active.bills} bills
          {activeBought !== null && activeBought !== undefined && <> · bought {money(activeBought)}</>}
        </div>
      )}
    </div>
  );
}

const CATEGORY_COLORS = ["#6D3BEB", "#3B9BF5", "#2FC58B", "#F5B425", "#F0609E"];

/** Share of item sales by category: the four largest, with the rest combined. */
export function CategoryDonut({ items }: { items: NamedValue[] }) {
  const sorted = [...items].filter(i => i.value > 0).sort((a, b) => b.value - a.value);
  const shown = sorted.length > 5
    ? [...sorted.slice(0, 4), { name: "Others", value: sorted.slice(4).reduce((a, i) => a + i.value, 0) }]
    : sorted;
  const total = shown.reduce((a, i) => a + i.value, 0);

  if (total <= 0) return <p className={styles.empty}>No sales in this period.</p>;

  let offset = 0;
  return (
    <div className={styles.donut}>
      <div className={styles.ring}>
        <svg viewBox="0 0 42 42" role="img" aria-label="Sales by category">
          {shown.map((item, i) => {
            const share = (item.value / total) * 100;
            const segment = (
              <circle
                key={item.name}
                cx={21}
                cy={21}
                r={15.9155}
                fill="none"
                stroke={CATEGORY_COLORS[i]}
                strokeWidth={6.4}
                strokeDasharray={`${share} ${100 - share}`}
                strokeDashoffset={-offset}
              >
                <title>{`${item.name}: ${money(item.value)}`}</title>
              </circle>
            );
            offset += share;
            return segment;
          })}
        </svg>
        <div className={styles.ringMid}>
          <b>{money(total)}</b>
          <span>Item sales</span>
        </div>
      </div>
      <ul className={styles.cats}>
        {shown.map((item, i) => (
          <li key={item.name} title={`${item.name}: ${money(item.value)}`}>
            <i className={styles.dot} style={{ background: CATEGORY_COLORS[i] }} />
            <span className={styles.catName}>{item.name}</span>
            <span>{((item.value / total) * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
