"use client";

import React from "react";
import { Search } from "lucide-react";
import styles from "./reports.module.css";

export function Panel({ title, icon: Icon, size = "mid", extra, sub, children }: {
  title: string;
  icon: React.ElementType;
  size?: "mid" | "tall" | "auto";
  extra?: React.ReactNode;
  sub?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={`${styles.card} ${styles.panel} ${styles[size]}`}>
      <div className={styles.head}>
        <h2><Icon size={14} strokeWidth={1.8} />{title}</h2>
        {extra}
      </div>
      {sub && <p className={styles.sub}>{sub}</p>}
      {children}
    </section>
  );
}

export function Row({ cols, children }: { cols?: string; children: React.ReactNode }) {
  return (
    <div className={styles.row} style={cols ? ({ "--cols": cols } as React.CSSProperties) : undefined}>
      {children}
    </div>
  );
}

export interface Stat {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  icon: React.ElementType;
  tone?: string;
}

export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <div className={styles.cards} style={{ "--count": stats.length } as React.CSSProperties}>
      {stats.map(({ label, value, note, icon: Icon, tone }) => (
        <div key={label} className={`${styles.card} ${styles.kpi}`}>
          <span className={styles.icon}><Icon size={15} strokeWidth={1.8} /></span>
          <span className={styles.kpiText}>
            <small>{label}</small>
            <b className={`${styles.small} ${tone || ""}`} title={typeof value === "string" ? value : undefined}>{value}</b>
            {note && <small>{note}</small>}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface Column {
  head: string;
  align?: "right" | "center";
}

export function DataTable({ columns, rows, empty = "Nothing to show for these dates." }: {
  columns: Column[];
  rows: { key: React.Key; cells: React.ReactNode[] }[];
  empty?: string;
}) {
  const align = (column: Column) => (column.align ? styles[column.align] : undefined);
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>{columns.map(c => <th key={c.head} className={align(c)}>{c.head}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.key}>
              {row.cells.map((cell, i) => (
                <td key={i} className={align(columns[i])} title={typeof cell === "string" ? cell : undefined}>{cell}</td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={columns.length} className={styles.empty}>{empty}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <div className={styles.search}>
      <Search size={12} />
      <input type="text" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </div>
  );
}
