"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  DollarSign,
  Search,
  RefreshCw,
  Download,
  Clock,
  AlertTriangle,
  Calendar,
  Building2,
  RotateCcw,
  CheckCircle2,
  XCircle,
  FileText,
  SlidersHorizontal,
  X
} from "lucide-react";

export default function AccountsPayablePage() {
  return (
    <PermissionGuard permission="purchases.view">
      <AccountsPayableContent />
    </PermissionGuard>
  );
}

function AccountsPayableContent() {
  const [payables, setPayables] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({
    totalOutstanding: 0,
    totalOverdue: 0,
    dueThisWeek: 0,
    dueThisMonth: 0,
    buckets: { current: 0, days1To30: 0, days31To60: 0, days61To90: 0, above90Days: 0 },
  });
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedSupplier, setSelectedSupplier] = useState("All");

  // Writeoff Modal
  const [isWriteoffOpen, setIsWriteoffOpen] = useState(false);
  const [writeoffForm, setWriteoffForm] = useState({ payableId: "", reason: "" });
  const [actionLoading, setActionLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Metadata
  useEffect(() => {
    async function loadSuppliers() {
      try {
        const res = await fetch("/api/suppliers");
        if (res.ok) {
          const json = await res.json();
          const list = json.suppliers || json;
          setSuppliers(list.map((s: any) => ({ id: s.id, name: s.name })));
        }
      } catch (err) {
        console.error("Suppliers load error:", err);
      }
    }
    loadSuppliers();
  }, []);

  // Fetch Accounts Payable & Ageing
  const fetchPayables = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (selectedSupplier !== "All") query.append("supplierId", selectedSupplier);

      const res = await fetch(`/api/accounts-payable?${query.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setPayables(json.payables || []);
        if (json.summary) setSummary(json.summary);
      }
    } catch (err) {
      console.error("Fetch payables error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayables();
  }, [selectedSupplier]);

  // Recalculate Ageing
  const handleRecalculateAgeing = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/accounts-payable/recalculate", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Recalculation failed");

      triggerToast(json.message || "Ageing recalculated successfully!", "success");
      fetchPayables();
    } catch (err: any) {
      triggerToast(err.message || "Recalculation failed", "error");
    } finally {
      setLoading(false);
    }
  };

  // Submit Writeoff
  const handleWriteoffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!writeoffForm.payableId) return triggerToast("Select a payable bill to write off", "error");

    setActionLoading(true);
    try {
      const res = await fetch("/api/accounts-payable/writeoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(writeoffForm),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Writeoff failed");

      triggerToast("Accounts Payable bill written off successfully. GL entries posted.", "success");
      setIsWriteoffOpen(false);
      fetchPayables();
    } catch (err: any) {
      triggerToast(err.message || "Writeoff failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (payables.length === 0) return triggerToast("No payables to export", "info");

    const headers = ["Supplier Name", "Bill #", "Invoice #", "Bill Date", "Due Date", "Ageing Days", "Ageing Bucket", "Bill Amount (₹)", "Outstanding (₹)", "Status"];
    const rows = payables.map((p) => [
      `"${p.supplierName}"`,
      `"${p.billNumber}"`,
      `"${p.invoiceNumber}"`,
      new Date(p.billDate).toLocaleDateString(),
      new Date(p.dueDate).toLocaleDateString(),
      p.ageingDays,
      `"${p.bucket}"`,
      p.billAmount,
      p.amountOutstanding,
      p.status,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Accounts_Payable_Ageing_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported to CSV", "success");
  };

  return (
    <SidebarLayout title="Accounts Payable & Ageing Dashboard">
      <div className="bm-page">
        <PageHeader title="Accounts Payable" subtitle="Supplier bills that are still to be paid" />
        <div className="bm-page-body font-sans">
        
        {/* Toast */}
        {toast && (
          <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toast.type === "error" ? "bg-rose-950 text-rose-100 border-rose-800" :
            toast.type === "info" ? "bg-blue-950 text-blue-100 border-blue-800" : "bg-emerald-950 text-emerald-100 border-emerald-800"
          }`}>
            <span>{toast.message}</span>
          </div>
        )}

        {/* Dashboard Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-purple-200 bg-purple-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">Total Outstanding Payables</span>
              <DollarSign size={16} className="text-purple-500" />
            </div>
            <p className="text-2xl font-black text-purple-950 mt-2">
              ₹{Number(summary.totalOutstanding || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-rose-200 bg-rose-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Total Overdue Amount</span>
              <AlertTriangle size={16} className="text-rose-500" />
            </div>
            <p className="text-2xl font-black text-rose-950 mt-2">
              ₹{Number(summary.totalOverdue || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Due This Week</span>
              <Clock size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-amber-950 mt-2">
              ₹{Number(summary.dueThisWeek || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-blue-200 bg-blue-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">Due This Month</span>
              <Calendar size={16} className="text-blue-500" />
            </div>
            <p className="text-2xl font-black text-blue-950 mt-2">
              ₹{Number(summary.dueThisMonth || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        {/* Ageing Buckets Cards */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <h4 className="text-xs font-black uppercase text-slate-500 tracking-wider">Accounts Payable Ageing Buckets</h4>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-center">
              <span className="text-[10px] font-bold text-emerald-800 uppercase">Current (Not Due)</span>
              <p className="text-base font-black text-emerald-950 mt-1">₹{Number(summary.buckets?.current || 0).toLocaleString("en-IN")}</p>
            </div>

            <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-center">
              <span className="text-[10px] font-bold text-blue-800 uppercase">1–30 Days</span>
              <p className="text-base font-black text-blue-950 mt-1">₹{Number(summary.buckets?.days1To30 || 0).toLocaleString("en-IN")}</p>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-center">
              <span className="text-[10px] font-bold text-amber-800 uppercase">31–60 Days</span>
              <p className="text-base font-black text-amber-950 mt-1">₹{Number(summary.buckets?.days31To60 || 0).toLocaleString("en-IN")}</p>
            </div>

            <div className="p-3 bg-orange-50 border border-orange-200 rounded-xl text-center">
              <span className="text-[10px] font-bold text-orange-800 uppercase">61–90 Days</span>
              <p className="text-base font-black text-orange-950 mt-1">₹{Number(summary.buckets?.days61To90 || 0).toLocaleString("en-IN")}</p>
            </div>

            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-center">
              <span className="text-[10px] font-bold text-rose-800 uppercase">90+ Days (High Risk)</span>
              <p className="text-base font-black text-rose-950 mt-1">₹{Number(summary.buckets?.above90Days || 0).toLocaleString("en-IN")}</p>
            </div>
          </div>
        </div>

        {/* Action Controls & Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-slate-500 uppercase">Filter Supplier:</label>
            <select
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 focus:outline-none"
            >
              <option value="All">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleRecalculateAgeing}
              className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
            >
              <RotateCcw size={14} /> Recalculate Ageing
            </button>

            <button
              onClick={() => setIsWriteoffOpen(true)}
              className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
            >
              <XCircle size={14} /> Write off Payable
            </button>

            <button
              onClick={handleExportCSV}
              className="px-3 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Outstanding Payables Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4">Bill Ref #</th>
                  <th className="py-3.5 px-4">Bill Date</th>
                  <th className="py-3.5 px-4">Due Date</th>
                  <th className="py-3.5 px-4 text-center">Ageing Days</th>
                  <th className="py-3.5 px-4 text-center">Ageing Bucket</th>
                  <th className="py-3.5 px-4 text-right">Bill Amount (₹)</th>
                  <th className="py-3.5 px-4 text-right">Outstanding (₹)</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Loading Accounts Payable Ageing...
                    </td>
                  </tr>
                ) : payables.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No open accounts payable found. All supplier bills are clear!
                    </td>
                  </tr>
                ) : (
                  payables.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900">{p.supplierName}</td>
                      <td className="py-3.5 px-4 font-mono font-bold text-blue-600">{p.billNumber}</td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {new Date(p.billDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {new Date(p.dueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-4 text-center font-bold text-slate-700">{p.ageingDays}d</td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.bucket === "Current" ? "bg-emerald-100 text-emerald-800" :
                          p.bucket === "1-30 Days" ? "bg-blue-100 text-blue-800" :
                          p.bucket === "31-60 Days" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"
                        }`}>
                          {p.bucket}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-slate-900">
                        ₹{Number(p.billAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-rose-700">
                        ₹{Number(p.amountOutstanding).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          {p.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Write off Payable */}
        {isWriteoffOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <XCircle size={18} className="text-rose-600" /> Write off Payable Bill
                </h3>
                <button onClick={() => setIsWriteoffOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleWriteoffSubmit} className="space-y-4 text-xs font-semibold">
                
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Select Payable Bill *</label>
                  <select
                    required
                    value={writeoffForm.payableId}
                    onChange={(e) => setWriteoffForm({ ...writeoffForm, payableId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                  >
                    <option value="">-- Select Bill --</option>
                    {payables.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.supplierName} - Bill #{p.billNumber} (₹{p.amountOutstanding})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Reason for Write-off *</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Disputed quality discount credit negotiated with supplier"
                    value={writeoffForm.reason}
                    onChange={(e) => setWriteoffForm({ ...writeoffForm, reason: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-semibold text-slate-900 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsWriteoffOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
                  >
                    {actionLoading && <RefreshCw size={14} className="animate-spin" />}
                    Confirm Write-off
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
