"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import EmployeeModuleTabs from "@/components/EmployeeModuleTabs";
import {
  Wallet,
  Plus,
  RefreshCw,
  AlertCircle,
  X,
  Users,
  IndianRupee,
  Eye,
} from "lucide-react";

interface PayrollRun {
  id: string;
  month: number;
  year: number;
  status: "Draft" | "Processing" | "Finalized" | "Paid";
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  payslipCount: number;
  processedByName: string | null;
  processedAt: string | null;
  finalizedAt: string | null;
  createdAt: string;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STATUS_STYLES: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-600 border-slate-300",
  Processing: "bg-amber-50 text-amber-700 border-amber-200",
  Finalized: "bg-blue-50 text-blue-700 border-blue-200",
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export default function PayrollPage() {
  const router = useRouter();
  const [runs, setRuns] = useState<PayrollRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  const [showModal, setShowModal] = useState(false);
  const now = new Date();
  const [runMonth, setRunMonth] = useState(now.getMonth() + 1);
  const [runYear, setRunYear] = useState(now.getFullYear());
  const [runError, setRunError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchRuns();
  }, [statusFilter]);

  const fetchRuns = async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const qs = statusFilter !== "All" ? `?status=${statusFilter}` : "";
      const res = await fetch(`/api/payroll/runs${qs}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Failed to load payroll runs");
        setRuns([]);
        return;
      }
      setRuns(data.runs || []);
    } catch (err) {
      console.error("Error fetching payroll runs:", err);
      setErrorMessage("An unexpected error occurred while loading payroll runs.");
    } finally {
      setLoading(false);
    }
  };

  const stats = useMemo(() => {
    const draft = runs.filter((r) => r.status === "Draft").length;
    const finalized = runs.filter((r) => r.status === "Finalized").length;
    const paid = runs.filter((r) => r.status === "Paid").length;
    return { total: runs.length, draft, finalized, paid };
  }, [runs]);

  const handleRunPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/payroll/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: runMonth, year: runYear }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to run payroll");

      setShowModal(false);
      router.push(`/employees/payroll/${data.payrollRun.id}`);
    } catch (err: any) {
      setRunError(err.message || "Failed to run payroll.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SidebarLayout title="Payroll Processing">
      <div className="bm-page">
        <PageHeader title="Payroll Processing" subtitle="Generate monthly payroll from Salary Structures and Attendance, finalize to General Ledger, and disburse.">
          <button
            onClick={() => {
              setRunError("");
              setShowModal(true);
            }}
            className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
          >
            <Plus size={12} /> Run Payroll
          </button>
        </PageHeader>
        <EmployeeModuleTabs />
        <div className="bm-page-body">
        


        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle size={16} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={fetchRuns} className="underline font-extrabold hover:text-rose-900 cursor-pointer">
              Retry
            </button>
          </div>
        )}

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{stats.total}</b> total runs</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-amber-700"><b className="text-[13px]">{stats.draft}</b> draft</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{stats.finalized}</b> finalized</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{stats.paid}</b> paid</span>
        </div>

        {/* Filter toolbar */}
        <div className="flex flex-wrap gap-2 items-center">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Processing">Processing</option>
            <option value="Finalized">Finalized</option>
            <option value="Paid">Paid</option>
          </select>

          <button
            onClick={fetchRuns}
            title="Refresh List"
            className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center transition-colors"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>

          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {runs.length} payroll run(s)
          </span>
        </div>

        {/* Payroll Runs Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Period</th>
                  <th className="py-2.5 text-left">Employees</th>
                  <th className="py-2.5 text-right">Gross</th>
                  <th className="py-2.5 text-right">Deductions</th>
                  <th className="py-2.5 text-right">Net Payable</th>
                  <th className="py-2.5 text-center">Status</th>
                  <th className="py-2.5 text-left">Processed By</th>
                  <th className="py-2.5 text-center px-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 font-medium">Loading payroll runs...</td>
                  </tr>
                ) : runs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 font-medium">No payroll runs found. Click "Run Payroll" to generate one.</td>
                  </tr>
                ) : (
                  runs.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                            {MONTH_NAMES[r.month - 1].charAt(0)}
                          </div>
                          <span className="font-bold text-slate-900">{MONTH_NAMES[r.month - 1]} {r.year}</span>
                        </div>
                      </td>
                      <td className="py-2 flex items-center gap-1.5 text-slate-600 font-bold">
                        <Users size={12} className="text-slate-400" /> {r.payslipCount}
                      </td>
                      <td className="py-2 text-right font-mono font-bold text-slate-900">
                        ₹{r.totalGross.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 text-right font-mono text-rose-600 font-bold">
                        -₹{r.totalDeductions.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 text-right font-mono font-black text-emerald-700">
                        ₹{r.totalNet.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border w-max ${STATUS_STYLES[r.status] || STATUS_STYLES.Draft}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 text-slate-500 font-semibold">{r.processedByName || "—"}</td>
                      <td className="py-2 text-center px-3">
                        <button
                          onClick={() => router.push(`/employees/payroll/${r.id}`)}
                          title="View Payroll Run"
                          className="px-2 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white font-bold text-[9px] transition-all inline-flex items-center gap-1"
                        >
                          <Eye size={11} /> View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {showModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-extrabold text-base flex items-center gap-2">
                    <Wallet size={18} className="text-emerald-400" /> Run Payroll
                  </h3>
                  <p className="text-[11px] text-slate-400">Generates draft payslips for every active employee</p>
                </div>
                <button onClick={() => setShowModal(false)} className="text-slate-400 hover:text-white transition-colors cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleRunPayroll} className="p-6 space-y-4">
                {runError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{runError}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Month</label>
                    <select
                      value={runMonth}
                      onChange={(e) => setRunMonth(parseInt(e.target.value, 10))}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      {MONTH_NAMES.map((m, i) => (
                        <option key={m} value={i + 1}>{m}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Year</label>
                    <input
                      type="number"
                      min={2000}
                      max={2100}
                      value={runYear}
                      onChange={(e) => setRunYear(parseInt(e.target.value, 10) || now.getFullYear())}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-violet-500"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Days absent with no attendance record are treated as unpaid (LOP) by default. You can review every payslip before finalizing to the General Ledger.
                </p>

                <div className="pt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 border border-slate-200 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-md shadow-violet-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-60"
                  >
                    {submitting ? "Generating..." : "Generate Draft Payroll"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        </div>
      </div>
    </SidebarLayout>
  );
}
