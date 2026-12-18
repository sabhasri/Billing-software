"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import { RefreshCw, Shield, ScrollText, Download } from "lucide-react";

interface AuditLogItem {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  module: string;
  action: string;
  description: string;
  details: string;
  referenceId: string;
  metadata: string;
  ipAddress: string;
}

const PAGE_SIZE = 50;

export default function AuditLogsPage() {
  return (
    <PermissionGuard permission="settings.manage">
      <AuditLogsContent />
    </PermissionGuard>
  );
}

function AuditLogsContent() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [userFilter, setUserFilter] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const fetchLogs = useCallback(async (targetPage: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(targetPage));
      params.set("limit", String(PAGE_SIZE));
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (userFilter.trim()) params.set("user", userFilter.trim());
      if (moduleFilter.trim()) params.set("module", moduleFilter.trim());
      if (actionFilter.trim()) params.set("action", actionFilter.trim());
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);

      const res = await fetch(`/api/audit-logs?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
      }
    } catch (err) {
      console.error("Failed to fetch audit logs:", err);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, userFilter, moduleFilter, actionFilter, startDate, endDate]);

  useEffect(() => {
    fetchLogs(page);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchLogs(1);
  };

  const handleRefresh = () => fetchLogs(page);

  const handleExportCSV = () => {
    if (logs.length === 0) return;
    const headers = ["Timestamp", "User", "Role", "Module", "Action", "Description", "Reference", "IP Address"];
    const rows = logs.map((l) => [
      l.timestamp,
      l.user,
      l.role,
      l.module,
      l.action,
      (l.description || "").replace(/"/g, '""'),
      l.referenceId,
      l.ipAddress,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${cell ?? ""}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-logs-page-${page}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Group the current page of logs into day buckets for the timeline view.
  // The API pre-formats `timestamp` as "Nov 18, 2026, 10:42 AM" (en-US, no raw
  // ISO field is returned), so the date portion is re-parsed from that string.
  const groupedLogs = useMemo(() => {
    const todayKey = new Date().toDateString();
    const yesterdayKey = new Date(Date.now() - 86400000).toDateString();
    const groups: { label: string; items: AuditLogItem[] }[] = [];
    const indexByKey = new Map<string, number>();

    logs.forEach((l) => {
      const parts = l.timestamp.split(", ");
      const dateOnly = parts.slice(0, 2).join(", "); // e.g. "Nov 18, 2026"
      const parsed = new Date(dateOnly);
      const valid = !isNaN(parsed.getTime());
      const key = valid ? parsed.toDateString() : "unknown";

      let label: string;
      if (!valid) label = "Unknown Date";
      else if (key === todayKey) label = "Today";
      else if (key === yesterdayKey) label = "Yesterday";
      else label = parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

      if (!indexByKey.has(key)) {
        indexByKey.set(key, groups.length);
        groups.push({ label, items: [] });
      }
      groups[indexByKey.get(key)!].items.push(l);
    });

    return groups;
  }, [logs]);

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Audit Logs" subtitle="A complete, read-only trail of security and business actions taken across your store — who did what, and when.">
          <button
              onClick={handleRefresh}
              className="h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 bg-white"
            >
              <RefreshCw size={12} className={loading ? "animate-spin text-violet-600" : "text-slate-400"} />
              Refresh
            </button><button
              onClick={handleExportCSV}
              disabled={logs.length === 0}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95"
            >
              <Download size={12} /> Export Page (CSV)
            </button>
        </PageHeader>
        <div className="bm-page-body">


        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{total.toLocaleString()}</b> total records</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{page}</b> / {totalPages} page</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{logs.length}</b> of {PAGE_SIZE} showing</span>
        </div>

        {/* Filter Bar */}
        <form onSubmit={handleApplyFilters} className="flex items-end gap-2.5 flex-wrap">
          <div className="flex-1 min-w-[220px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search description, action, user..."
              className="w-full h-9 bg-white border border-slate-200 rounded-lg px-3 text-[12px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <input
            type="text"
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            placeholder="User"
            className="h-9 w-[120px] bg-white border border-slate-200 rounded-lg px-3 text-[12px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />

          <input
            type="text"
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            placeholder="Module"
            className="h-9 w-[120px] bg-white border border-slate-200 rounded-lg px-3 text-[12px] font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-2.5 text-[12px] font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />

          <button
            type="submit"
            className="h-9 px-4 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[12px] font-bold transition-colors"
          >
            Apply Filters
          </button>
        </form>

        {/* Activity Timeline */}
        <div className="space-y-5">
          {loading && logs.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <RefreshCw className="mx-auto mb-2 text-slate-300 animate-spin" size={28} />
              <p className="text-[12px] font-semibold">Loading audit logs...</p>
            </div>
          ) : groupedLogs.length === 0 ? (
            <div className="py-16 text-center text-slate-400">
              <Shield className="mx-auto mb-2 text-slate-300" size={28} />
              <p className="text-[12px] font-semibold">No audit log records found matching your criteria.</p>
            </div>
          ) : (
            groupedLogs.map((group) => (
              <div key={group.label}>
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3 mt-2">{group.label}</div>
                <div className="relative pl-5 space-y-1">
                  <div className="absolute left-1 top-1 bottom-1 w-px bg-slate-200" />
                  {group.items.map((l) => {
                    const timeOnly = l.timestamp.split(", ")[2] || l.timestamp;
                    const isFailure = /fail/i.test(l.action);
                    return (
                      <div key={l.id} className="relative py-3">
                        <span className={`absolute -left-5 top-[19px] w-1.5 h-1.5 rounded-full ${isFailure ? "bg-rose-600" : "bg-violet-600"}`} />
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="font-bold text-slate-900 text-[13px]">
                            {l.user} <span className="text-[10px] text-slate-400 font-bold uppercase ml-1">{l.role}</span>
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 whitespace-nowrap">{timeOnly}</span>
                        </div>
                        <p className={`text-[12px] mt-0.5 ${isFailure ? "text-rose-600 font-semibold" : "text-slate-600"}`}>
                          {l.description}
                        </p>
                        <p className="text-[10.5px] text-slate-400 mt-1 flex items-center gap-2">
                          <span className="font-semibold text-violet-700 bg-violet-50 px-1.5 py-0.5 rounded">{l.module}</span>
                          <span className="font-bold text-slate-500">{l.action}</span>
                          {l.referenceId && <span className="font-mono">{l.referenceId}</span>}
                          {l.ipAddress && <span className="font-mono text-slate-300">{l.ipAddress}</span>}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 pt-4">
          <p className="text-[11px] font-semibold text-slate-400">
            Page {page} of {totalPages} &middot; {total.toLocaleString()} total records
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="h-7 w-7 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-[12px]"
            >
              ‹
            </button>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="h-7 w-7 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors text-[12px]"
            >
              ›
            </button>
          </div>
        </div>

        </div>
      </div>
    </SidebarLayout>
  );
}
