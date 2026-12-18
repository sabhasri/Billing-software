"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  BookOpen,
  Search,
  RefreshCw,
  Download,
  Building2,
  Calendar,
  ArrowUpRight,
  ArrowDownLeft,
  FileText,
  Printer,
  DollarSign,
  Layers,
  ChevronRight
} from "lucide-react";

export default function SupplierLedgerPage() {
  return (
    <PermissionGuard permission="purchases.view">
      <SupplierLedgerContent />
    </PermissionGuard>
  );
}

function SupplierLedgerContent() {
  const [activeTab, setActiveTab] = useState<"transactions" | "statement">("transactions");

  // Data States
  const [entries, setEntries] = useState<any[]>([]);
  const [summary, setSummary] = useState({ totalEntries: 0, totalDebits: 0, totalCredits: 0, netBalance: 0 });
  const [statementData, setStatementData] = useState<any | null>(null);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; code: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedSupplier, setSelectedSupplier] = useState<string>("All");
  const [transactionType, setTransactionType] = useState<string>("All");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Suppliers Metadata
  useEffect(() => {
    async function loadSuppliers() {
      try {
        const res = await fetch("/api/suppliers");
        if (res.ok) {
          const json = await res.json();
          const list = json.suppliers || json;
          setSuppliers(list.map((s: any) => ({ id: s.id, name: s.name, code: s.code })));
        }
      } catch (err) {
        console.error("Suppliers load error:", err);
      }
    }
    loadSuppliers();
  }, []);

  // Fetch Ledger Transactions or Statement
  const fetchLedgerData = async () => {
    setLoading(true);
    try {
      if (activeTab === "transactions") {
        const query = new URLSearchParams();
        if (selectedSupplier !== "All") query.append("supplierId", selectedSupplier);
        if (transactionType !== "All") query.append("transactionType", transactionType);
        if (startDate) query.append("startDate", startDate);
        if (endDate) query.append("endDate", endDate);

        const res = await fetch(`/api/supplier-ledger?${query.toString()}`);
        if (res.ok) {
          const json = await res.json();
          setEntries(json.data || []);
          if (json.summary) setSummary(json.summary);
        }
      } else {
        if (selectedSupplier === "All" || !selectedSupplier) {
          setStatementData(null);
          setLoading(false);
          return;
        }

        const query = new URLSearchParams();
        if (startDate) query.append("startDate", startDate);
        if (endDate) query.append("endDate", endDate);

        const res = await fetch(`/api/supplier-ledger/${selectedSupplier}?${query.toString()}`);
        if (res.ok) {
          const json = await res.json();
          setStatementData(json.data || null);
        }
      }
    } catch (err) {
      console.error("Fetch ledger data error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLedgerData();
  }, [activeTab, selectedSupplier, transactionType, startDate, endDate]);

  // Export CSV
  const handleExportCSV = () => {
    if (activeTab === "transactions") {
      if (entries.length === 0) return triggerToast("No entries to export", "info");
      const headers = ["Date", "Transaction Type", "Ref #", "Supplier", "Description", "Debit (₹)", "Credit (₹)", "Running Balance (₹)"];
      const rows = entries.map((e) => [
        new Date(e.transactionDate).toLocaleDateString(),
        `"${e.transactionType}"`,
        `"${e.referenceNumber}"`,
        `"${e.supplier?.name}"`,
        `"${e.description || ""}"`,
        e.debit,
        e.credit,
        e.runningBalance,
      ]);

      const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `Supplier_Ledger_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      triggerToast("Exported to CSV", "success");
    } else {
      if (!statementData || !statementData.statement) return triggerToast("No statement to export", "info");
      const headers = ["Date", "Type", "Reference #", "Description", "Debit (₹)", "Credit (₹)", "Balance (₹)"];
      const rows = statementData.statement.map((s: any) => [
        new Date(s.date).toLocaleDateString(),
        `"${s.transactionType}"`,
        `"${s.referenceNumber}"`,
        `"${s.description || ""}"`,
        s.debit,
        s.credit,
        s.runningBalance,
      ]);

      const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r: any) => r.join(","))].join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `Statement_${statementData.supplier?.name}_${Date.now()}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      triggerToast("Exported Statement to CSV", "success");
    }
  };

  return (
    <SidebarLayout title="Supplier Ledger & Statement">
      <div className="bm-page">
        <PageHeader title="Supplier Ledger & Statement" subtitle="Purchases, payments and balance for each supplier" />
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

        {/* Summary Widgets */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Entries</span>
              <BookOpen size={16} className="text-blue-500" />
            </div>
            <p className="text-2xl font-black text-slate-900 mt-2">{summary.totalEntries || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Total Purchases (Credits)</span>
              <ArrowDownLeft size={16} className="text-emerald-500" />
            </div>
            <p className="text-xl font-black text-emerald-950 mt-2">
              ₹{Number(summary.totalCredits || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-blue-200 bg-blue-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">Total Payments (Debits)</span>
              <ArrowUpRight size={16} className="text-blue-500" />
            </div>
            <p className="text-xl font-black text-blue-950 mt-2">
              ₹{Number(summary.totalDebits || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-200 bg-purple-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">Net Outstanding Balance</span>
              <DollarSign size={16} className="text-purple-500" />
            </div>
            <p className="text-xl font-black text-purple-950 mt-2">
              ₹{Number(summary.netBalance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>

        {/* Tab Controls & Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab("transactions")}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === "transactions"
                    ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Layers size={14} /> All Supplier Ledger Entries
              </button>

              <button
                onClick={() => setActiveTab("statement")}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                  activeTab === "statement"
                    ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <FileText size={14} /> Itemized Account Statement
              </button>
            </div>

            <div className="flex items-center gap-2">
              {activeTab === "statement" && (
                <button
                  onClick={() => window.print()}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 font-bold text-xs rounded-xl flex items-center gap-1.5"
                >
                  <Printer size={14} /> Print Statement
                </button>
              )}

              <button
                onClick={handleExportCSV}
                className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Select Supplier</label>
              <select
                value={selectedSupplier}
                onChange={(e) => setSelectedSupplier(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
              >
                <option value="All">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>

            {activeTab === "transactions" && (
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Transaction Type</label>
                <select
                  value={transactionType}
                  onChange={(e) => setTransactionType(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                >
                  <option value="All">All Transaction Types</option>
                  <option value="Purchase Invoice">Purchase Invoice</option>
                  <option value="Payment">Payment</option>
                  <option value="Purchase Return">Purchase Return</option>
                  <option value="Debit Note">Debit Note</option>
                  <option value="Credit Note">Credit Note</option>
                  <option value="Manual Adjustment">Manual Adjustment</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Tab 1: All Ledger Transactions Table */}
        {activeTab === "transactions" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Reference #</th>
                    <th className="py-3.5 px-4">Supplier</th>
                    <th className="py-3.5 px-4">Description</th>
                    <th className="py-3.5 px-4 text-right">Debit / Payment (₹)</th>
                    <th className="py-3.5 px-4 text-right">Credit / Purchase (₹)</th>
                    <th className="py-3.5 px-4 text-right">Running Balance (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                        Loading Supplier Ledger Transactions...
                      </td>
                    </tr>
                  ) : entries.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        No ledger transactions found matching criteria.
                      </td>
                    </tr>
                  ) : (
                    entries.map((e) => (
                      <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 text-slate-600">
                          {new Date(e.transactionDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            e.transactionType === "Purchase Invoice" ? "bg-emerald-100 text-emerald-800" :
                            e.transactionType === "Payment" ? "bg-blue-100 text-blue-800" : "bg-slate-100 text-slate-700"
                          }`}>
                            {e.transactionType}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-blue-600">{e.referenceNumber}</td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{e.supplier?.name}</td>
                        <td className="py-3.5 px-4 text-slate-500 max-w-xs truncate">{e.description}</td>
                        <td className="py-3.5 px-4 text-right font-bold text-blue-600">
                          {Number(e.debit) > 0 ? `₹${Number(e.debit).toFixed(2)}` : "-"}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-emerald-600">
                          {Number(e.credit) > 0 ? `₹${Number(e.credit).toFixed(2)}` : "-"}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900">
                          ₹{Number(e.runningBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Itemized Supplier Account Statement */}
        {activeTab === "statement" && (
          <div>
            {selectedSupplier === "All" || !selectedSupplier ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
                <Building2 size={32} className="mx-auto mb-2 opacity-30" />
                Select a specific Supplier from the dropdown above to view their itemized statement.
              </div>
            ) : !statementData ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
                <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                Generating Supplier Account Statement...
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-6 space-y-6 font-sans">
                
                {/* Statement Header */}
                <div className="flex justify-between items-start border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-xl font-black text-slate-900">{statementData.supplier?.name}</h2>
                    <p className="text-xs text-slate-500 font-mono">Supplier Code: {statementData.supplier?.code} | GSTIN: {statementData.supplier?.gstin || "N/A"}</p>
                    <p className="text-xs text-slate-500 mt-1">Phone: {statementData.supplier?.phone || "N/A"} | Email: {statementData.supplier?.email || "N/A"}</p>
                  </div>
                  <div className="text-right">
                    <span className="px-3 py-1 bg-purple-100 text-purple-900 font-black rounded-xl text-xs">
                      Supplier Statement
                    </span>
                    <p className="text-xs text-slate-500 mt-2 font-bold">
                      Period: {statementData.period?.startDate} to {statementData.period?.endDate}
                    </p>
                  </div>
                </div>

                {/* Balance Summary Banner */}
                <div className="grid grid-cols-4 gap-3 bg-slate-900 text-white p-4 rounded-2xl text-xs font-bold">
                  <div>
                    <span className="text-slate-400 uppercase text-[10px]">Opening Balance</span>
                    <p className="text-base font-black mt-0.5">₹{statementData.openingBalance?.toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px]">Total Purchases (Credit)</span>
                    <p className="text-base font-black text-emerald-400 mt-0.5">₹{statementData.totalCredits?.toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px]">Total Payments (Debit)</span>
                    <p className="text-base font-black text-blue-400 mt-0.5">₹{statementData.totalDebits?.toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px]">Closing Payable Balance</span>
                    <p className="text-lg font-black text-amber-400 mt-0.5">₹{statementData.closingBalance?.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
                  </div>
                </div>

                {/* Statement Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                        <th className="p-3">Date</th>
                        <th className="p-3">Transaction Type</th>
                        <th className="p-3">Reference #</th>
                        <th className="p-3">Description</th>
                        <th className="p-3 text-right">Debit (₹)</th>
                        <th className="p-3 text-right">Credit (₹)</th>
                        <th className="p-3 text-right">Running Balance (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                      {statementData.statement?.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-slate-400">
                            No ledger transactions for this period.
                          </td>
                        </tr>
                      ) : (
                        statementData.statement?.map((st: any) => (
                          <tr key={st.id} className="hover:bg-slate-50">
                            <td className="p-3 text-slate-600">{new Date(st.date).toLocaleDateString("en-IN")}</td>
                            <td className="p-3 font-bold text-slate-900">{st.transactionType}</td>
                            <td className="p-3 font-mono font-bold text-blue-600">{st.referenceNumber}</td>
                            <td className="p-3 text-slate-500">{st.description}</td>
                            <td className="p-3 text-right text-blue-600 font-bold">{st.debit > 0 ? `₹${st.debit.toFixed(2)}` : "-"}</td>
                            <td className="p-3 text-right text-emerald-600 font-bold">{st.credit > 0 ? `₹${st.credit.toFixed(2)}` : "-"}</td>
                            <td className="p-3 text-right font-black text-slate-900">₹{st.runningBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

              </div>
            )}
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
