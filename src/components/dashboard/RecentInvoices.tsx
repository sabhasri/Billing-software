"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import type { TransactionPage } from "@/lib/dashboard/types";
import { Card, Chip, money } from "./parts";

export default function RecentInvoices({ refreshKey }: { refreshKey: number }) {
  const [query, setQuery] = useState("");
  const [days, setDays] = useState("0");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<TransactionPage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    // Wait briefly so typing does not send a request for every letter.
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ section: "transactions", q: query, days, page: String(page) });
        const res = await fetch(`/api/dashboard?${params}`, { signal: controller.signal });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Could not load invoices");
        setData(json);
        setError("");
      } catch (e: any) {
        if (e.name !== "AbortError") setError(e.message);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, days, page, refreshKey]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const field = "border border-[#ECEBF5] rounded-lg px-2.5 py-1.5 text-[11px] bg-white focus:outline-none focus:ring-1 focus:ring-[#5636E8]";

  return (
    <Card
      title="Recent invoices"
      action={
        <div className="flex gap-2">
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setPage(1); }}
            placeholder="Search invoice or customer"
            aria-label="Search invoices"
            className={`${field} w-44`}
          />
          <select value={days} onChange={e => { setDays(e.target.value); setPage(1); }} aria-label="Date range" className={field}>
            <option value="0">All dates</option>
            <option value="1">Today</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </div>
      }
    >
      {error ? (
        <p className="text-xs text-rose-700 py-3">{error}</p>
      ) : !data ? (
        <p className="text-xs text-slate-400 py-3">Loading invoices…</p>
      ) : data.rows.length === 0 ? (
        <p className="text-xs text-slate-400 py-3">No invoices match.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-xs whitespace-nowrap">
              <thead>
                <tr className="text-left text-[10px] uppercase text-slate-400 border-b border-[#ECEBF5]">
                  {["Invoice", "Date", "Customer", "Total", "Method", "Status", ""].map((h, i) => (
                    <th key={i} className={`py-1.5 px-2 ${h === "Total" ? "text-right" : ""}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map(r => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-1.5 px-2 font-bold text-slate-900">{r.invoiceNumber}</td>
                    <td className="py-1.5 px-2">{new Date(r.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</td>
                    <td className="py-1.5 px-2 max-w-40 truncate">{r.customer}</td>
                    <td className="py-1.5 px-2 text-right font-bold text-slate-900">{money(r.total)}</td>
                    <td className="py-1.5 px-2">{r.mode}</td>
                    <td className="py-1.5 px-2">
                      <Chip tone={r.status === "Paid" ? "good" : r.status === "Due" ? "warn" : "bad"}>{r.status}</Chip>
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      <Link href={`/receipts/${r.id}`} target="_blank" className="font-bold text-[#5636E8]">View</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-between text-[11px] text-slate-400 pt-2">
            <span>
              {(data.page - 1) * data.pageSize + 1}–{(data.page - 1) * data.pageSize + data.rows.length} of {data.total}
            </span>
            <span className="flex gap-3 font-bold">
              <button disabled={data.page <= 1} onClick={() => setPage(data.page - 1)} className="disabled:opacity-40">‹ Prev</button>
              <button disabled={data.page >= pages} onClick={() => setPage(data.page + 1)} className="disabled:opacity-40">Next ›</button>
            </span>
          </div>
        </>
      )}
    </Card>
  );
}
