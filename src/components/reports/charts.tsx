"use client";

import React, { useEffect, useRef, useState } from "react";
import styles from "./reports.module.css";

function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, ...size };
}

type Point = [number, number];

/** Smooth line through the points that never rises above or dips below the real values. */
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

const L = 34, B = 15, T = 12, R = 8;

function Grid({ w, max, y, whole }: { w: number; max: number; y: (v: number) => number; whole?: boolean }) {
  return (
    <>
      {[0, 0.25, 0.5, 0.75, 1].map(f => (
        <g key={f}>
          <line x1={L} x2={w - R} y1={y(max * f)} y2={y(max * f)} stroke="#EFEDF8" />
          <text x={0} y={y(max * f) + 3} fontSize={9.5} fill="#6E6E85">{whole ? Math.round(max * f) : short(max * f)}</text>
        </g>
      ))}
    </>
  );
}

/** One value per day or month, drawn as a filled line. */
export function AreaChart({ labels, values, describe, whole, label }: {
  labels: string[];
  values: number[];
  describe: (value: number) => string;
  /** Show whole numbers on the scale, e.g. counts of invoices. */
  whole?: boolean;
  label: string;
}) {
  const { ref, w, h } = useSize();
  const [hover, setHover] = useState<number | null>(null);
  const n = values.length;
  const max = Math.max(...values, whole ? 4 : 1) * (whole ? 1 : 1.1);
  const x = (i: number) => (n > 1 ? L + (i * (w - L - R)) / (n - 1) : (L + w - R) / 2);
  const y = (v: number) => T + (h - T - B) * (1 - v / max);
  const points = values.map((v, i): Point => [x(i), y(v)]);

  return (
    <div ref={ref} className={styles.chart} onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && n > 0 && (
        <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
          <defs>
            <linearGradient id="reportArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#8B5CF6" stopOpacity="0.42" />
              <stop offset="1" stopColor="#8B5CF6" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <Grid w={w} max={max} y={y} whole={whole} />
          {labels.map((text, i) => (
            <text key={i} x={x(i)} y={h - 3} fontSize={9.5} fill="#6E6E85" textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"}>{text}</text>
          ))}
          <path d={`${curve(points)}L${x(n - 1)},${h - B}L${x(0)},${h - B}Z`} fill="url(#reportArea)" />
          <path d={curve(points)} fill="none" stroke="#5636E8" strokeWidth={2} />
          {points.map(([px, py], i) => <circle key={i} cx={px} cy={py} r={2.8} fill="#fff" stroke="#5636E8" strokeWidth={1.6} />)}
          {values.map((_, i) => (
            <rect key={i} x={x(i) - (w - L) / n / 2} y={0} width={(w - L) / n} height={h} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
      )}
      {hover !== null && w > 0 && (
        <div className={styles.tip} style={{ left: Math.min(w - 80, Math.max(75, x(hover))), top: Math.max(24, y(values[hover])) }}>
          {labels[hover]} · {describe(values[hover])}
        </div>
      )}
    </div>
  );
}

export interface BarSeries {
  values: number[];
  color: string;
}

/** Bars per day or month; two series sit side by side. */
export function BarsChart({ labels, series, describe, highlightLast, label }: {
  labels: string[];
  series: BarSeries[];
  describe: (index: number) => string;
  /** Fade every bar except the latest one (single series only). */
  highlightLast?: boolean;
  label: string;
}) {
  const { ref, w, h } = useSize();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const max = Math.max(...series.flatMap(s => s.values), 1) * 1.1;
  const slot = (w - L - R) / (n || 1);
  const x = (i: number) => L + (i + 0.5) * slot;
  const y = (v: number) => T + (h - T - B) * (1 - v / max);
  const width = Math.max(2, Math.min(16, slot * (series.length > 1 ? 0.3 : 0.45)));
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor((w - L) / 28))));

  return (
    <div ref={ref} className={styles.chart} onMouseLeave={() => setHover(null)}>
      {w > 0 && h > 0 && n > 0 && (
        <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
          <Grid w={w} max={max} y={y} />
          {labels.map((text, i) =>
            i % every === 0 ? <text key={i} x={x(i)} y={h - 3} fontSize={9.5} fill="#6E6E85" textAnchor="middle">{text}</text> : null
          )}
          {series.map((s, si) =>
            s.values.map((v, i) =>
              v > 0 ? (
                <rect
                  key={`${si}-${i}`}
                  x={x(i) - (series.length * width) / 2 + si * (width + 1)}
                  y={y(v)}
                  width={width}
                  height={Math.max(1, h - B - y(v))}
                  rx={3}
                  fill={s.color}
                  opacity={highlightLast && i !== n - 1 ? 0.45 : 1}
                />
              ) : null
            )
          )}
          {labels.map((_, i) => (
            <rect key={i} x={x(i) - slot / 2} y={0} width={slot} height={h} fill="transparent" onMouseEnter={() => setHover(i)} />
          ))}
        </svg>
      )}
      {hover !== null && w > 0 && (
        <div className={styles.tip} style={{ left: Math.min(w - 90, Math.max(85, x(hover))), top: Math.max(24, y(Math.max(...series.map(s => s.values[hover] ?? 0)))) }}>
          {describe(hover)}
        </div>
      )}
    </div>
  );
}

const COLORS = ["#6D3BEB", "#2FC58B", "#3B9BF5", "#F5B425", "#F0609E", "#14B8C4", "#9A87F3", "#E5683C"];

/** Share of a total, with every category listed with its value. */
export function ValueDonut({ items, total, caption, format }: {
  items: { name: string; value: number }[];
  total: number;
  caption: string;
  format: (value: number) => string;
}) {
  const sorted = [...items].sort((a, b) => b.value - a.value);
  let offset = 0;
  return (
    <div className={styles.donut}>
      <div className={styles.ring}>
        <svg viewBox="0 0 42 42" role="img" aria-label={caption}>
          <circle cx={21} cy={21} r={15.9155} fill="none" stroke="#F1EFFA" strokeWidth={6.4} />
          {sorted.map((item, i) => {
            const share = total > 0 ? (item.value / total) * 100 : 0;
            const segment = (
              <circle
                key={item.name}
                cx={21}
                cy={21}
                r={15.9155}
                fill="none"
                stroke={COLORS[i % COLORS.length]}
                strokeWidth={6.4}
                strokeDasharray={`${share} ${100 - share}`}
                strokeDashoffset={-offset}
              >
                <title>{`${item.name}: ${format(item.value)}`}</title>
              </circle>
            );
            offset += share;
            return segment;
          })}
        </svg>
        <div className={styles.ringMid}>
          {format(total).replace(/\.00$/, "")}
          <span>{caption}</span>
        </div>
      </div>
      <ul className={styles.legend}>
        {sorted.map((item, i) => (
          <li key={item.name}>
            <i className={styles.dot} style={{ background: COLORS[i % COLORS.length] }} />
            <b>{item.name}</b>
            <span>{format(item.value).replace(/\.00$/, "")} ({total > 0 ? ((item.value / total) * 100).toFixed(0) : 0}%)</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
