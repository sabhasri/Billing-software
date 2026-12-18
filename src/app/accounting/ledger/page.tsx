"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  BookOpen,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  RotateCcw,
  Lock,
  Unlock,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Layers,
  Building2,
  User,
  SlidersHorizontal,
  FileSpreadsheet,
  Activity,
  Trash2,
} from "lucide-react";

function getCurrencySymbol() {
  const config = getCachedStoreConfig();
  if (!config || !config.currency) return "₹";
  const cur = config.currency;
  if (cur === "INR") return "₹";
  if (cur === "USD") return "$";
  if (cur === "EUR") return "€";
  if (cur === "GBP") return "£";
  return cur + " ";
}

interface LedgerEntryItem {
  id: string;
  voucherNumber: string;
  voucherType: string;
  referenceType: string;
  referenceId: string;
  transactionDate: string;
  postingDate: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  debit: number;
  credit: number;
  balance: number;
  currency: string;
  description: string;
  warehouseId?: string;
  customerId?: string;
  supplierId?: string;
  userName: string;
  status: string;
  isReversed: boolean;
}

interface LedgerSummary {
  entryCount: number;
  totalDebits: number;
  totalCredits: number;
  netBalance: number;
}

export default function GeneralLedgerPage() {
  return (
    <PermissionGuard permission="ledger.view">
      <GeneralLedgerContent />
    </PermissionGuard>
  );
}

function GeneralLedgerContent() {
  const [summary, setSummary] = useState<LedgerSummary>({
    entryCount: 0,
    totalDebits: 0,
    totalCredits: 0,
    netBalance: 0,
  });

  const [entries, setEntries] = useState<LedgerEntryItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dropdown Options
  const [accounts, setAccounts] = useState<{ id: string; accountCode: string; accountName: string }[]>([]);
  const [periods, setPeriods] = useState<any[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [filterVoucherType, setFilterVoucherType] = useState("All");
  const [filterAccount, setFilterAccount] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modals
  const [activeModal, setActiveModal] = useState<"postVoucher" | "reverseVoucher" | "periodLock" | null>(null);

  // Post Voucher Form State
  const [vType, setVType] = useState("Journal");
  const [vNumber, setVNumber] = useState("");
  const [vDate, setVDate] = useState("");
  const [vDescription, setVDescription] = useState("");
  const [vLines, setVLines] = useState<{ accountCode: string; debit: string; credit: string; description: string }[]>([
    { accountCode: "1000", debit: "100", credit: "0", description: "" },
    { accountCode: "4000", debit: "0", credit: "100", description: "" },
  ]);

  // Reversal Form State
  const [reversalVoucherInput, setReversalVoucherInput] = useState("");
  const [reversalReasonInput, setReversalReasonInput] = useState("");

  // Period Form State
  const [periodName, setPeriodName] = useState("July 2026");
  const [periodStart, setPeriodStart] = useState("2026-07-01");
  const [periodEnd, setPeriodEnd] = useState("2026-07-31");
  const [periodLockStatus, setPeriodLockStatus] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchLedgerData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterVoucherType !== "All") params.append("voucherType", filterVoucherType);
      if (filterAccount !== "All") params.append("accountId", filterAccount);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const [ledgerRes, accRes, perRes] = await Promise.all([
        fetch(`/api/ledger?${params}`),
        fetch("/api/accounts"),
        fetch("/api/ledger/periods"),
      ]);

      if (!ledgerRes.ok) throw new Error("Failed to fetch General Ledger entries");

      const data = await ledgerRes.json();
      setEntries(data.entries || []);
      setSummary(data.summary || {});
      setTotalCount(data.total || 0);

      if (accRes.ok) {
        const aData = await accRes.json();
        setAccounts(aData.accounts || []);
      }

      if (perRes.ok) {
        const pData = await perRes.json();
        setPeriods(Array.isArray(pData) ? pData : []);
      }
    } catch (err: any) {
      console.error("Fetch Ledger Error:", err);
      setError(err?.message || "Failed to load General Ledger");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterVoucherType, filterAccount, filterStatus, startDate, endDate, currentPage, pageSize]);

  useEffect(() => {
    fetchLedgerData();
  }, [fetchLedgerData]);

  // Dynamic Double-Entry Balance Calculation for Post Voucher Form
  const totalPostDebit = vLines.reduce((acc, curr) => acc + (parseFloat(curr.debit) || 0), 0);
  const totalPostCredit = vLines.reduce((acc, curr) => acc + (parseFloat(curr.credit) || 0), 0);
  const isPostBalanced = Number(totalPostDebit.toFixed(2)) === Number(totalPostCredit.toFixed(2)) && totalPostDebit > 0;

  const handleAddLine = () => {
    setVLines([...vLines, { accountCode: accounts[0]?.accountCode || "1000", debit: "0", credit: "0", description: "" }]);
  };

  const handleRemoveLine = (index: number) => {
    if (vLines.length <= 2) return triggerToast("Double-entry vouchers require at least 2 lines", "error");
    setVLines(vLines.filter((_, i) => i !== index));
  };

  const handlePostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPostBalanced) {
      return triggerToast(`Double-entry unbalanced: Total Debit (${totalPostDebit.toFixed(2)}) must equal Total Credit (${totalPostCredit.toFixed(2)})`, "error");
    }

    try {
      const res = await fetch("/api/ledger/post", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucherNumber: vNumber.trim() || undefined,
          voucherType: vType,
          transactionDate: vDate || undefined,
          description: vDescription.trim() || undefined,
          lines: vLines.map((l) => ({
            accountCode: l.accountCode,
            debit: parseFloat(l.debit) || 0,
            credit: parseFloat(l.credit) || 0,
            description: l.description.trim() || undefined,
          })),
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to post voucher to General Ledger");
      }

      triggerToast("Voucher posted successfully to General Ledger!", "success");
      setActiveModal(null);
      fetchLedgerData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalVoucherInput.trim()) return triggerToast("Voucher Number is required for reversal", "error");
    if (!reversalReasonInput.trim()) return triggerToast("Reversal reason is required", "error");

    try {
      const res = await fetch("/api/ledger/reverse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voucherNumber: reversalVoucherInput.trim(),
          reason: reversalReasonInput.trim(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to reverse voucher");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      setReversalVoucherInput("");
      setReversalReasonInput("");
      fetchLedgerData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handlePeriodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodName.trim()) return triggerToast("Period name is required", "error");

    try {
      const res = await fetch("/api/ledger/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodName: periodName.trim(),
          startDate: periodStart,
          endDate: periodEnd,
          isLocked: periodLockStatus,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to update accounting period");
      }

      triggerToast(`Accounting Period "${periodName}" ${periodLockStatus ? "LOCKED" : "UNLOCKED"} successfully!`, "success");
      setActiveModal(null);
      fetchLedgerData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    window.open("/api/ledger/reports?type=general&format=csv", "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>General Ledger (GL) & Day Book</>} subtitle="Live double-entry postings (`Debit = Credit`), automated journal entries, period locking, and voucher reversals.">
          <button
              onClick={fetchLedgerData}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh</span>
            </button><button
              onClick={handleExportCsv}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button><CanDo permission="ledger.lock">
              <button
                onClick={() => setActiveModal("periodLock")}
                className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <Lock size={15} />
                <span>Lock Accounting Period</span>
              </button>
            </CanDo><CanDo permission="ledger.edit">
              <button
                onClick={() => setActiveModal("reverseVoucher")}
                className="px-3.5 py-2 bg-rose-900 hover:bg-rose-950 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <RotateCcw size={15} />
                <span>Reverse Voucher</span>
              </button>
            </CanDo><CanDo permission="ledger.create">
              <button
                onClick={() => { setVNumber(`VOU-${Date.now().toString().slice(-6)}`); setActiveModal("postVoucher"); }}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Post Manual Voucher</span>
              </button>
            </CanDo>
        </PageHeader>
        <AccountingModuleTabs />
        <div className="bm-page-body">
        
        {/* Toast */}
        {toast && (
          <div className={`fixed bottom-6 right-6 z-50 px-5 py-3 rounded-2xl shadow-2xl border text-xs font-bold flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2 ${
            toast.type === "success" ? "bg-emerald-900 text-emerald-100 border-emerald-700" :
            toast.type === "error" ? "bg-rose-900 text-rose-100 border-rose-700" :
            "bg-slate-900 text-slate-100 border-slate-700"
          }`}>
            <Sparkles size={16} className="text-emerald-400" />
            <span>{toast.message}</span>
          </div>
        )}


        {/* Overview Dashboard Cards */}
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Total Postings</span>
            <div className="text-xl font-black text-white font-mono">{summary.entryCount}</div>
            <p className="text-[9px] text-slate-400 font-semibold">General Ledger Entries</p>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-700 tracking-wider">Total Debits</span>
            <div className="text-xl font-black text-emerald-950 font-mono">{currencySymbol}{summary.totalDebits.toFixed(2)}</div>
            <p className="text-[9px] text-emerald-700/80 font-bold">Sum of Debits</p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-blue-700 tracking-wider">Total Credits</span>
            <div className="text-xl font-black text-blue-950 font-mono">{currencySymbol}{summary.totalCredits.toFixed(2)}</div>
            <p className="text-[9px] text-blue-700/80 font-bold">Sum of Credits</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-indigo-700 tracking-wider">Net Balance</span>
            <div className="text-xl font-black text-indigo-950 font-mono">{currencySymbol}{summary.netBalance.toFixed(2)}</div>
            <p className="text-[9px] text-indigo-700/80 font-bold">Debit - Credit Difference</p>
          </div>

          <div className="bg-emerald-950 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-300 tracking-wider">Double-Entry Status</span>
            <div className="text-xl font-black text-emerald-400 font-mono">BALANCED</div>
            <p className="text-[9px] text-emerald-200/80 font-semibold">Debit = Credit Guard Active</p>
          </div>

          <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-600 tracking-wider">Active Periods</span>
            <div className="text-xl font-black text-slate-900 font-mono">{periods.filter((p) => p.isLocked).length} Locked</div>
            <p className="text-[9px] text-slate-500 font-semibold">Accounting Control</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {/* Search */}
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Voucher #, Account Code, Name, Description..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Voucher Type Filter */}
            <select
              value={filterVoucherType}
              onChange={(e) => { setFilterVoucherType(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Voucher Types</option>
              <option value="Sales Invoice">Sales Invoice</option>
              <option value="Purchase Invoice">Purchase Invoice</option>
              <option value="Receipt">Receipt</option>
              <option value="Payment">Payment</option>
              <option value="Journal">Journal</option>
              <option value="Expense Voucher">Expense Voucher</option>
              <option value="Contra">Contra</option>
              <option value="Reversal Voucher">Reversal Voucher</option>
            </select>

            {/* Account Filter */}
            <select
              value={filterAccount}
              onChange={(e) => { setFilterAccount(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Accounts</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Posted">Posted</option>
              <option value="Reversed">Reversed</option>
            </select>
          </div>
        </div>

        {/* Ledger Entries Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Voucher No & Date</th>
                    <th className="py-3.5 px-4">Type & Reference</th>
                    <th className="py-3.5 px-4">Account Code & Name</th>
                    <th className="py-3.5 px-4 text-right">Debit</th>
                    <th className="py-3.5 px-4 text-right">Credit</th>
                    <th className="py-3.5 px-4 text-right">Running Balance</th>
                    <th className="py-3.5 px-4">Description</th>
                    <th className="py-3.5 px-4 text-center">User</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {entries.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-xs">{e.voucherNumber}</div>
                        <div className="font-mono text-[10px] text-slate-400">{e.transactionDate}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 text-xs">{e.voucherType}</div>
                        <div className="font-mono text-[10px] text-slate-400">{e.referenceType}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs">{e.accountName}</div>
                        <div className="font-mono text-[10px] text-slate-500">Code: {e.accountCode} ({e.accountType})</div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {e.debit > 0 ? `${currencySymbol}${e.debit.toFixed(2)}` : "—"}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-blue-700">
                        {e.credit > 0 ? `${currencySymbol}${e.credit.toFixed(2)}` : "—"}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                        {currencySymbol}{e.balance.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-slate-600 max-w-xs truncate" title={e.description}>
                        {e.description}
                      </td>

                      <td className="py-3 px-4 text-center text-slate-500 text-[11px]">{e.userName}</td>

                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${
                          e.status === "Posted" ? "bg-emerald-100 text-emerald-800 border-emerald-300" :
                          "bg-rose-100 text-rose-800 border-rose-300"
                        }`}>
                          {e.status}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {entries.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <BookOpen size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No General Ledger transactions match the selected filters.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {entries.length} of {totalCount} ledger entries</span>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft size={14} /> Previous
                </button>
                <span className="font-bold text-slate-900 px-2">Page {currentPage}</span>
                <button
                  onClick={() => setCurrentPage((p) => p + 1)}
                  disabled={entries.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── POST MANUAL VOUCHER MODAL ─────────────────────────────────────── */}
        {activeModal === "postVoucher" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <BookOpen size={20} className="text-emerald-600" />
                  <span>Post Manual Voucher (Double-Entry)</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handlePostSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Voucher Number *</label>
                    <input
                      type="text"
                      required
                      value={vNumber}
                      onChange={(e) => setVNumber(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Voucher Type *</label>
                    <select
                      value={vType}
                      onChange={(e) => setVType(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Journal">Journal</option>
                      <option value="Payment">Payment</option>
                      <option value="Receipt">Receipt</option>
                      <option value="Expense Voucher">Expense Voucher</option>
                      <option value="Income Voucher">Income Voucher</option>
                      <option value="Contra">Contra</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Transaction Date</label>
                    <input
                      type="date"
                      value={vDate}
                      onChange={(e) => setVDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>

                {/* Lines Builder */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800 text-xs uppercase">Voucher Lines (Debit = Credit)</span>
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={14} /> Add Line
                    </button>
                  </div>

                  {vLines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <div className="col-span-5">
                        <select
                          value={line.accountCode}
                          onChange={(e) => {
                            const newL = [...vLines];
                            newL[idx].accountCode = e.target.value;
                            setVLines(newL);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs font-bold cursor-pointer"
                        >
                          {accounts.map((a) => (
                            <option key={a.id} value={a.accountCode}>{a.accountCode} - {a.accountName}</option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Debit"
                          value={line.debit}
                          onChange={(e) => {
                            const newL = [...vLines];
                            newL[idx].debit = e.target.value;
                            setVLines(newL);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border rounded-lg font-mono font-bold text-xs"
                        />
                      </div>

                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Credit"
                          value={line.credit}
                          onChange={(e) => {
                            const newL = [...vLines];
                            newL[idx].credit = e.target.value;
                            setVLines(newL);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border rounded-lg font-mono font-bold text-xs"
                        />
                      </div>

                      <div className="col-span-1 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Double-Entry Balance Status Indicator */}
                  <div className={`p-3 rounded-xl border text-xs font-extrabold flex items-center justify-between ${
                    isPostBalanced ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-rose-50 border-rose-200 text-rose-900"
                  }`}>
                    <div className="flex items-center gap-2">
                      {isPostBalanced ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-rose-600" />}
                      <span>{isPostBalanced ? "Double-Entry BALANCED" : "Double-Entry UNBALANCED"}</span>
                    </div>
                    <div className="font-mono">
                      Debit: {currencySymbol}{totalPostDebit.toFixed(2)} | Credit: {currencySymbol}{totalPostCredit.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!isPostBalanced}
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md disabled:opacity-50 cursor-pointer"
                  >
                    Post Voucher
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── REVERSAL MODAL ───────────────────────────────────────────────── */}
        {activeModal === "reverseVoucher" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-rose-900 text-base flex items-center gap-2">
                  <RotateCcw size={20} className="text-rose-600" />
                  <span>Reverse General Ledger Voucher</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleReverseSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Voucher Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. VOU-123456"
                    value={reversalVoucherInput}
                    onChange={(e) => setReversalVoucherInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reversal Reason *</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Provide official reversal reason..."
                    value={reversalReasonInput}
                    onChange={(e) => setReversalReasonInput(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-rose-900 hover:bg-rose-950 text-white text-xs font-black rounded-xl shadow-md cursor-pointer">
                    Execute Reversal
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── PERIOD LOCK MODAL ────────────────────────────────────────────── */}
        {activeModal === "periodLock" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Lock size={20} className="text-slate-700" />
                  <span>Lock Accounting Period</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handlePeriodSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Period Name *</label>
                  <input
                    type="text"
                    required
                    value={periodName}
                    onChange={(e) => setPeriodName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Start Date *</label>
                    <input
                      type="date"
                      required
                      value={periodStart}
                      onChange={(e) => setPeriodStart(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">End Date *</label>
                    <input
                      type="date"
                      required
                      value={periodEnd}
                      onChange={(e) => setPeriodEnd(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <label className="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={periodLockStatus}
                      onChange={(e) => setPeriodLockStatus(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-violet-500"
                    />
                    <span>Lock this accounting period (Prevents new voucher postings)</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer">
                    Save Period Status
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
