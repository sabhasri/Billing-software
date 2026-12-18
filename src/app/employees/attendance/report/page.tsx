"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import EmployeeModuleTabs from "@/components/EmployeeModuleTabs";
import AttendanceViewSwitch from "@/components/AttendanceViewSwitch";
import { CalendarRange, ChevronLeft, ChevronRight, Download, AlertCircle, RefreshCw, Search } from "lucide-react";

type Period = "week" | "month" | "year" | "custom";

interface ReportEmployee {
  id: string;
  name: string;
  employeeCode: string;
  department: string;
  designation: string;
  activeFrom: string;
  countableDays: number;
  present: number;
  halfDay: number;
  absent: number;
  leave: number;
  weekOff: number;
  holiday: number;
  unmarked: number;
  totalHours: number;
  days?: Record<string, string>;
}

interface ReportData {
  range: { startDate: string; endDate: string; totalDays: number };
  asOf: string;
  gridAvailable: boolean;
  employees: ReportEmployee[];
  totals: {
    present: number;
    halfDay: number;
    absent: number;
    leave: number;
    weekOff: number;
    holiday: number;
    unmarked: number;
    totalHours: number;
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
// Local calendar date helpers (never use toISOString for dates shown to the user).
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseLocal = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
const todayLocal = () => fmt(new Date());

function computeRange(period: Period, anchor: string, customStart: string, customEnd: string): [string, string] {
  const a = parseLocal(anchor);
  if (period === "week") {
    const start = new Date(a);
    start.setDate(a.getDate() - ((a.getDay() + 6) % 7)); // Monday
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return [fmt(start), fmt(end)];
  }
  if (period === "month") {
    return [fmt(new Date(a.getFullYear(), a.getMonth(), 1, 12)), fmt(new Date(a.getFullYear(), a.getMonth() + 1, 0, 12))];
  }
  if (period === "year") {
    return [fmt(new Date(a.getFullYear(), 0, 1, 12)), fmt(new Date(a.getFullYear(), 11, 31, 12))];
  }
  return [customStart, customEnd];
}

function shiftAnchor(period: Period, anchor: string, dir: 1 | -1): string {
  const a = parseLocal(anchor);
  if (period === "week") a.setDate(a.getDate() + 7 * dir);
  else if (period === "month") return fmt(new Date(a.getFullYear(), a.getMonth() + dir, 1, 12));
  else if (period === "year") return fmt(new Date(a.getFullYear() + dir, 0, 1, 12));
  return fmt(a);
}

function periodLabel(period: Period, start: string, end: string): string {
  const s = parseLocal(start);
  const e = parseLocal(end);
  if (period === "month") return s.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  if (period === "year") return String(s.getFullYear());
  const f = (d: Date, withYear: boolean) =>
    d.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
  return `${f(s, s.getFullYear() !== e.getFullYear())} – ${f(e, true)}`;
}

const CELL: Record<string, { label: string; cls: string }> = {
  Present: { label: "P", cls: "bg-emerald-100 text-emerald-700" },
  Absent: { label: "A", cls: "bg-rose-100 text-rose-700" },
  "Half Day": { label: "½", cls: "bg-amber-100 text-amber-700" },
  Leave: { label: "L", cls: "bg-violet-100 text-violet-700" },
  "Week Off": { label: "W", cls: "bg-slate-200 text-slate-600" },
  Holiday: { label: "H", cls: "bg-sky-100 text-sky-700" },
};

const WEEKDAY = ["S", "M", "T", "W", "T", "F", "S"];

function listDays(start: string, end: string): string[] {
  const out: string[] = [];
  const cur = parseLocal(start);
  const last = parseLocal(end);
  while (cur <= last) {
    out.push(fmt(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

export default function AttendanceReportPage() {
  const [period, setPeriod] = useState<Period>("month");
  const [anchor, setAnchor] = useState<string>(todayLocal());
  const [customStart, setCustomStart] = useState<string>(() => {
    const d = new Date();
    return fmt(new Date(d.getFullYear(), d.getMonth(), 1, 12));
  });
  const [customEnd, setCustomEnd] = useState<string>(todayLocal());
  const [search, setSearch] = useState("");

  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  const [startDate, endDate] = useMemo(
    () => computeRange(period, anchor, customStart, customEnd),
    [period, anchor, customStart, customEnd]
  );

  useEffect(() => {
    fetchReport();
  }, [startDate, endDate]);

  const fetchReport = async () => {
    if (!startDate || !endDate) return;
    setLoading(true);
    setErrorMessage("");
    try {
      const query = new URLSearchParams({ startDate, endDate, asOf: todayLocal() });
      const res = await fetch(`/api/attendance/report?${query.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error || "Failed to load attendance report");
        setData(null);
        return;
      }
      setData(json);
    } catch (err) {
      console.error("Error loading attendance report:", err);
      setErrorMessage("An unexpected error occurred while loading the report.");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  const employees = useMemo(() => {
    const list = data?.employees || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.department.toLowerCase().includes(q)
    );
  }, [data, search]);

  const dayList = useMemo(
    () => (data?.gridAvailable ? listDays(data.range.startDate, data.range.endDate) : []),
    [data]
  );

  const handleExportCsv = () => {
    if (!data) return;
    const header = [
      "Employee ID", "Name", "Department", "Present", "Half Day", "Absent", "Leave",
      "Week Off", "Holiday", "Not marked", "Hours", ...dayList,
    ];
    const rows = employees.map((e) => [
      e.employeeCode, e.name, e.department, e.present, e.halfDay, e.absent, e.leave,
      e.weekOff, e.holiday, e.unmarked, e.totalHours, ...dayList.map((d) => e.days?.[d] || ""),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance_${data.range.startDate}_to_${data.range.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totals = data?.totals;

  return (
    <SidebarLayout title="Attendance Report">
      <div className="bm-page">
        <PageHeader title="Attendance Report" subtitle="Weekly, monthly and yearly attendance for every employee">
          <AttendanceViewSwitch /><button
              onClick={handleExportCsv}
              disabled={!data || employees.length === 0}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 disabled:opacity-40"
            >
              <Download size={12} className="text-slate-400" /> Export CSV
            </button>
        </PageHeader>
        <EmployeeModuleTabs />
        <div className="bm-page-body">
        


        {/* Period controls */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            {(["week", "month", "year", "custom"] as const).map((p) => (
              <button
                key={p}
                onClick={() => {
                  setPeriod(p);
                  if (p !== "custom") setAnchor(todayLocal());
                }}
                className={`px-3 h-7 rounded-md text-[11.5px] font-bold capitalize transition-colors ${
                  period === p ? "bg-violet-600 text-white" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {p === "week" ? "This week" : p === "month" ? "This month" : p === "year" ? "This year" : "Custom"}
              </button>
            ))}
          </div>

          {period !== "custom" ? (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setAnchor(shiftAnchor(period, anchor, -1))}
                title="Previous"
                className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center"
              >
                <ChevronLeft size={14} />
              </button>
              <span className="min-w-44 text-center text-[12.5px] font-black text-slate-900">
                {periodLabel(period, startDate, endDate)}
              </span>
              <button
                onClick={() => setAnchor(shiftAnchor(period, anchor, 1))}
                title="Next"
                className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-bold text-slate-800 focus:outline-none"
              />
              <span className="text-[11px] text-slate-400 font-bold">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-bold text-slate-800 focus:outline-none"
              />
            </div>
          )}

          <div className="relative flex-1 min-w-52">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search staff..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <button
            onClick={fetchReport}
            title="Refresh"
            className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2 font-bold">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Totals bar */}
        {totals && (
          <div className="flex flex-wrap items-center gap-4 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-[11.5px] font-semibold text-slate-500">
            <span className="text-emerald-700"><b className="text-[13px]">{totals.present}</b> present</span>
            <span className="w-px h-4 bg-slate-200" />
            <span className="text-amber-700"><b className="text-[13px]">{totals.halfDay}</b> half day</span>
            <span className="w-px h-4 bg-slate-200" />
            <span className="text-rose-600"><b className="text-[13px]">{totals.absent}</b> absent</span>
            <span className="w-px h-4 bg-slate-200" />
            <span><b className="text-[13px] text-slate-900">{totals.leave}</b> leave</span>
            <span className="w-px h-4 bg-slate-200" />
            <span><b className="text-[13px] text-slate-900">{totals.weekOff}</b> week off</span>
            <span className="w-px h-4 bg-slate-200" />
            <span className="text-sky-700"><b className="text-[13px]">{totals.holiday}</b> holiday</span>
            <span className="w-px h-4 bg-slate-200" />
            <span className="text-orange-600"><b className="text-[13px]">{totals.unmarked}</b> not marked</span>
            <span className="w-px h-4 bg-slate-200" />
            <span><b className="text-[13px] text-slate-900">{totals.totalHours}</b> hours</span>
          </div>
        )}

        {/* Day-by-day grid */}
        {data?.gridAvailable && (
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center flex-wrap gap-2">
              <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-wider">Day-by-day</h3>
              <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-black">
                {Object.entries(CELL).map(([status, c]) => (
                  <span key={status} className={`px-1.5 py-0.5 rounded ${c.cls}`}>
                    {c.label} {status}
                  </span>
                ))}
                <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-500">– Not marked</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="text-[11px] border-collapse">
                <thead>
                  <tr className="text-[9px] font-extrabold uppercase text-slate-400 bg-slate-50/70">
                    <th className="py-2 px-3 text-left sticky left-0 bg-slate-50 z-10 min-w-44">Employee</th>
                    {dayList.map((d) => {
                      const dt = parseLocal(d);
                      return (
                        <th key={d} className={`py-1 px-0.5 w-7 text-center ${dt.getDay() === 0 ? "text-rose-400" : ""}`}>
                          <div>{dt.getDate()}</div>
                          <div className="font-bold">{WEEKDAY[dt.getDay()]}</div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {loading ? (
                    <tr>
                      <td colSpan={dayList.length + 1} className="py-10 text-center text-slate-400 font-medium">Loading...</td>
                    </tr>
                  ) : employees.length === 0 ? (
                    <tr>
                      <td colSpan={dayList.length + 1} className="py-10 text-center text-slate-400 font-medium">No employees found.</td>
                    </tr>
                  ) : (
                    employees.map((e) => (
                      <tr key={e.id}>
                        <td className="py-1.5 px-3 sticky left-0 bg-white z-10">
                          <p className="font-bold text-slate-900">{e.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">{e.employeeCode}</p>
                        </td>
                        {dayList.map((d) => {
                          const status = e.days?.[d];
                          if (status && CELL[status]) {
                            return (
                              <td key={d} className="p-0.5 text-center">
                                <span title={`${d}: ${status}`} className={`block rounded font-black py-1 ${CELL[status].cls}`}>
                                  {CELL[status].label}
                                </span>
                              </td>
                            );
                          }
                          const isCountable = d >= e.activeFrom && d <= (data?.asOf || "");
                          return (
                            <td key={d} className="p-0.5 text-center">
                              <span
                                title={isCountable ? `${d}: not marked` : d}
                                className={`block rounded py-1 font-black ${isCountable ? "bg-orange-50 text-orange-400" : "text-slate-200"}`}
                              >
                                {isCountable ? "–" : "·"}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Per-employee summary */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex justify-between items-center flex-wrap gap-2">
            <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-wider">
              Summary per employee {data && `(${data.range.totalDays} days)`}
            </h3>
            {data && !data.gridAvailable && (
              <p className="text-[11px] text-slate-400 font-semibold">
                The day-by-day grid is shown for ranges up to 2 months. Pick a week or a month to see it.
              </p>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Employee</th>
                  <th className="py-2.5 text-left">Department</th>
                  <th className="py-2.5 text-center">Present</th>
                  <th className="py-2.5 text-center">Half Day</th>
                  <th className="py-2.5 text-center">Absent</th>
                  <th className="py-2.5 text-center">Leave</th>
                  <th className="py-2.5 text-center">Week Off</th>
                  <th className="py-2.5 text-center">Holiday</th>
                  <th className="py-2.5 text-center">Not marked</th>
                  <th className="py-2.5 text-right px-3">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400 font-medium">Loading attendance report...</td>
                  </tr>
                ) : employees.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400 font-medium">No employees found.</td>
                  </tr>
                ) : (
                  employees.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2 px-3">
                        <p className="font-bold text-slate-900">{e.name}</p>
                        <p className="text-[10px] text-slate-400 font-mono">{e.employeeCode}</p>
                      </td>
                      <td className="py-2 text-violet-700 font-bold">{e.department}</td>
                      <td className="py-2 text-center text-emerald-700 font-black">{e.present}</td>
                      <td className="py-2 text-center text-amber-700 font-black">{e.halfDay}</td>
                      <td className="py-2 text-center text-rose-600 font-black">{e.absent}</td>
                      <td className="py-2 text-center">{e.leave}</td>
                      <td className="py-2 text-center">{e.weekOff}</td>
                      <td className="py-2 text-center text-sky-700">{e.holiday}</td>
                      <td className={`py-2 text-center font-black ${e.unmarked > 0 ? "text-orange-600" : "text-slate-300"}`}>
                        {e.unmarked}
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{e.totalHours}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-[11px] text-slate-400 font-semibold">
          "Not marked" counts only past days since the employee joined. Payroll treats not-marked days as unpaid absence.
        </p>
        </div>
      </div>
    </SidebarLayout>
  );
}
