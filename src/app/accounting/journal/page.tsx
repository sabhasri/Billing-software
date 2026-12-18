"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  FileText,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  Edit2,
  CheckCircle2,
  XCircle,
  Clock,
  RotateCcw,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  X,
  BookOpen,
  DollarSign,
  Send,
  Trash2,
  Building2,
  SlidersHorizontal,
  Check,
  Ban,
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

interface JournalLineItem {
  id?: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  description?: string;
  debit: number;
  credit: number;
}

interface JournalEntryItem {
  id: string;
  journalNumber: string;
  journalType: string;
  journalDate: string;
  referenceNumber: string;
  description: string;
  status: string;
  totalDebit: number;
  totalCredit: number;
  createdByName: string;
  approvedByName?: string | null;
  approvedAt?: string | null;
  lineCount: number;
  lines: JournalLineItem[];
}

interface JournalSummary {
  totalJournals: number;
  draftCount: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
  reversedCount: number;
  todayCount: number;
  monthlyJournalValue: number;
}

export default function JournalEntryPage() {
  return (
    <PermissionGuard permission="journal.view">
      <JournalEntryContent />
    </PermissionGuard>
  );
}

function JournalEntryContent() {
  const [summary, setSummary] = useState<JournalSummary>({
    totalJournals: 0,
    draftCount: 0,
    pendingCount: 0,
    approvedCount: 0,
    rejectedCount: 0,
    reversedCount: 0,
    todayCount: 0,
    monthlyJournalValue: 0,
  });

  const [journals, setJournals] = useState<JournalEntryItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dropdown options
  const [accounts, setAccounts] = useState<{ id: string; accountCode: string; accountName: string }[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterType, setFilterType] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modal States
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [viewJournal, setViewJournal] = useState<JournalEntryItem | null>(null);
  const [reversalJournal, setReversalJournal] = useState<JournalEntryItem | null>(null);
  const [reversalReason, setReversalReason] = useState("");

  // Create Journal Form State
  const [formType, setFormType] = useState("Manual Journal");
  const [formDate, setFormDate] = useState(new Date().toISOString().split("T")[0]);
  const [formRefNo, setFormRefNo] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formSubmitDirectly, setFormSubmitDirectly] = useState(false);

  const [formLines, setFormLines] = useState<{ accountId: string; debit: string; credit: string; description: string }[]>([
    { accountId: "", debit: "100", credit: "0", description: "" },
    { accountId: "", debit: "0", credit: "100", description: "" },
  ]);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchJournalsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (filterType !== "All") params.append("type", filterType);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const [jRes, aRes] = await Promise.all([
        fetch(`/api/journal?${params}`),
        fetch("/api/accounts"),
      ]);

      if (!jRes.ok) throw new Error("Failed to fetch Journal Entries");

      const data = await jRes.json();
      setJournals(data.journals || []);
      setSummary(data.summary || {});
      setTotalCount(data.total || 0);

      if (aRes.ok) {
        const accData = await aRes.json();
        setAccounts(accData.accounts || []);
        if (accData.accounts && accData.accounts.length >= 2) {
          setFormLines((prev) => [
            { accountId: prev[0]?.accountId || accData.accounts[0].id, debit: "100", credit: "0", description: "" },
            { accountId: prev[1]?.accountId || accData.accounts[1].id, debit: "0", credit: "100", description: "" },
          ]);
        }
      }
    } catch (err: any) {
      console.error("Fetch Journals Error:", err);
      setError(err?.message || "Failed to load journal entries");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterStatus, filterType, startDate, endDate, currentPage, pageSize]);

  useEffect(() => {
    fetchJournalsData();
  }, [fetchJournalsData]);

  // Double-Entry Balance Calculation for Create Form
  const totalDebit = formLines.reduce((acc, curr) => acc + (parseFloat(curr.debit) || 0), 0);
  const totalCredit = formLines.reduce((acc, curr) => acc + (parseFloat(curr.credit) || 0), 0);
  const isBalanced = Number(totalDebit.toFixed(2)) === Number(totalCredit.toFixed(2)) && totalDebit > 0;

  const handleAddLine = () => {
    setFormLines([...formLines, { accountId: accounts[0]?.id || "", debit: "0", credit: "0", description: "" }]);
  };

  const handleRemoveLine = (index: number) => {
    if (formLines.length <= 2) return triggerToast("At least 2 lines required for double-entry journal", "error");
    setFormLines(formLines.filter((_, i) => i !== index));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBalanced) {
      return triggerToast(`Double-entry unbalanced: Total Debit (${totalDebit.toFixed(2)}) must equal Total Credit (${totalCredit.toFixed(2)})`, "error");
    }

    try {
      const payload = {
        journalType: formType,
        journalDate: formDate,
        referenceNumber: formRefNo.trim() || undefined,
        description: formDescription.trim() || undefined,
        notes: formNotes.trim() || undefined,
        submitForApproval: formSubmitDirectly,
        lines: formLines.map((l) => ({
          accountId: l.accountId,
          debit: parseFloat(l.debit) || 0,
          credit: parseFloat(l.credit) || 0,
          description: l.description.trim() || undefined,
        })),
      };

      const res = await fetch("/api/journal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create journal entry");
      }

      const created = await res.json();
      triggerToast(`Journal Entry #${created.journalNumber} created successfully!`, "success");
      setCreateModalOpen(false);
      fetchJournalsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleSubmitForApproval = async (j: JournalEntryItem) => {
    try {
      const res = await fetch("/api/journal/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ journalId: j.id }),
      });

      if (!res.ok) throw new Error("Failed to submit journal for approval");
      triggerToast(`Journal #${j.journalNumber} submitted for manager approval.`, "info");
      fetchJournalsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleApproveJournal = async (j: JournalEntryItem) => {
    try {
      const res = await fetch("/api/journal/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ journalId: j.id }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to approve journal entry");
      }

      triggerToast(`Journal #${j.journalNumber} APPROVED & Posted automatically to General Ledger!`, "success");
      fetchJournalsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleRejectJournal = async (j: JournalEntryItem) => {
    const reason = prompt(`Enter rejection reason for Journal #${j.journalNumber}:`);
    if (reason === null) return;

    try {
      const res = await fetch("/api/journal/reject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ journalId: j.id, reason }),
      });

      if (!res.ok) throw new Error("Failed to reject journal entry");
      triggerToast(`Journal #${j.journalNumber} rejected.`, "info");
      fetchJournalsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reversalJournal) return;
    if (!reversalReason.trim()) return triggerToast("Reversal reason is required", "error");

    try {
      const res = await fetch("/api/journal/reverse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ journalId: reversalJournal.id, reason: reversalReason.trim() }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to reverse journal entry");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setReversalJournal(null);
      setReversalReason("");
      fetchJournalsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    window.open("/api/journal/reports?type=register&format=csv", "_blank");
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case "Draft":
        return "bg-slate-100 text-slate-700 border-slate-300";
      case "Pending Approval":
        return "bg-amber-100 text-amber-900 border-amber-300 font-bold";
      case "Approved":
        return "bg-emerald-100 text-emerald-900 border-emerald-300 font-bold";
      case "Rejected":
        return "bg-rose-100 text-rose-800 border-rose-300";
      case "Reversed":
        return "bg-indigo-100 text-indigo-900 border-indigo-300";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Journal Entry Management</>} subtitle="Multi-line double-entry journal vouchers, approval workflow, automatic GL posting, and audit reversals.">
          <button
              onClick={fetchJournalsData}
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
            </button><CanDo permission="journal.create">
              <button
                onClick={() => setCreateModalOpen(true)}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>New Journal Entry</span>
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
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-slate-400 tracking-wider">Total Journals</span>
            <div className="text-xl font-black text-white font-mono">{summary.totalJournals}</div>
            <p className="text-[9px] text-slate-400 font-semibold">Configured Vouchers</p>
          </div>

          <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-slate-600 tracking-wider">Draft</span>
            <div className="text-xl font-black text-slate-900 font-mono">{summary.draftCount}</div>
            <p className="text-[9px] text-slate-500 font-semibold">Unsubmitted</p>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-amber-800 tracking-wider">Pending Approval</span>
            <div className="text-xl font-black text-amber-950 font-mono">{summary.pendingCount}</div>
            <p className="text-[9px] text-amber-800 font-bold">Awaiting Manager</p>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-emerald-800 tracking-wider">Approved (GL Posted)</span>
            <div className="text-xl font-black text-emerald-950 font-mono">{summary.approvedCount}</div>
            <p className="text-[9px] text-emerald-800 font-bold">Posted to Ledger</p>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-rose-800 tracking-wider">Rejected</span>
            <div className="text-xl font-black text-rose-950 font-mono">{summary.rejectedCount}</div>
            <p className="text-[9px] text-rose-800 font-semibold">Declined</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-indigo-800 tracking-wider">Reversed</span>
            <div className="text-xl font-black text-indigo-950 font-mono">{summary.reversedCount}</div>
            <p className="text-[9px] text-indigo-800 font-semibold">Audit Reversals</p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-blue-800 tracking-wider">Today's Entries</span>
            <div className="text-xl font-black text-blue-950 font-mono">{summary.todayCount}</div>
            <p className="text-[9px] text-blue-800 font-semibold">Created Today</p>
          </div>

          <div className="bg-emerald-950 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[9px] font-black uppercase text-emerald-400 tracking-wider">Total Value</span>
            <div className="text-lg font-black text-emerald-300 font-mono truncate">{currencySymbol}{summary.monthlyJournalValue.toFixed(2)}</div>
            <p className="text-[9px] text-emerald-200/80 font-semibold">Cumulative Value</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Journal #, Reference #, Description..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Pending Approval">Pending Approval</option>
              <option value="Approved">Approved (GL Posted)</option>
              <option value="Rejected">Rejected</option>
              <option value="Reversed">Reversed</option>
            </select>

            <select
              value={filterType}
              onChange={(e) => { setFilterType(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Journal Types</option>
              <option value="Manual Journal">Manual Journal</option>
              <option value="Opening Entry">Opening Entry</option>
              <option value="Adjustment Entry">Adjustment Entry</option>
              <option value="Accrual Entry">Accrual Entry</option>
              <option value="Depreciation">Depreciation</option>
              <option value="Expense Allocation">Expense Allocation</option>
              <option value="Reversal Journal">Reversal Journal</option>
            </select>
          </div>
        </div>

        {/* Journal Entries Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Journal No & Date</th>
                    <th className="py-3.5 px-4">Type & Reference</th>
                    <th className="py-3.5 px-4">Description & Lines</th>
                    <th className="py-3.5 px-4 text-right">Total Debit</th>
                    <th className="py-3.5 px-4 text-right">Total Credit</th>
                    <th className="py-3.5 px-4 text-center">Creator / Approver</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {journals.map((j) => (
                    <tr key={j.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-xs">{j.journalNumber}</div>
                        <div className="font-mono text-[10px] text-slate-400">{j.journalDate}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 text-xs">{j.journalType}</div>
                        <div className="font-mono text-[10px] text-slate-400">Ref: {j.referenceNumber}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs max-w-xs truncate" title={j.description}>{j.description || "—"}</div>
                        <div className="text-[10px] text-emerald-600 font-semibold">{j.lineCount} Lines (Double-Entry)</div>
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {currencySymbol}{j.totalDebit.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-blue-700">
                        {currencySymbol}{j.totalCredit.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <div className="text-[11px] text-slate-800 font-semibold">{j.createdByName}</div>
                        {j.approvedByName && <div className="text-[10px] text-emerald-600">Appr: {j.approvedByName}</div>}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${getStatusBadgeClass(j.status)}`}>
                          {j.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setViewJournal(j)}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 rounded-lg transition-colors cursor-pointer"
                            title="View Details"
                          >
                            <Eye size={15} />
                          </button>

                          {j.status === "Draft" && (
                            <button
                              onClick={() => handleSubmitForApproval(j)}
                              className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                              title="Submit for Approval"
                            >
                              <Send size={12} /> Submit
                            </button>
                          )}

                          {j.status === "Pending Approval" && (
                            <CanDo permission="journal.approve">
                              <button
                                onClick={() => handleApproveJournal(j)}
                                className="px-2 py-1 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                                title="Approve Journal & Post to GL"
                              >
                                <Check size={12} /> Approve
                              </button>
                              <button
                                onClick={() => handleRejectJournal(j)}
                                className="p-1 hover:bg-rose-50 text-rose-600 rounded-lg cursor-pointer"
                                title="Reject Journal"
                              >
                                <Ban size={14} />
                              </button>
                            </CanDo>
                          )}

                          {j.status === "Approved" && (
                            <CanDo permission="journal.reverse">
                              <button
                                onClick={() => setReversalJournal(j)}
                                className="p-1.5 hover:bg-indigo-50 text-indigo-700 rounded-lg transition-colors cursor-pointer"
                                title="Reverse Journal Entry"
                              >
                                <RotateCcw size={15} />
                              </button>
                            </CanDo>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {journals.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <FileText size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No journal entries match the selected filters.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── CREATE JOURNAL ENTRY MODAL ─────────────────────────────────────── */}
        {createModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-3xl w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <FileText size={20} className="text-emerald-600" />
                  <span>Create Enterprise Journal Entry</span>
                </h3>
                <button onClick={() => setCreateModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Journal Type *</label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Manual Journal">Manual Journal</option>
                      <option value="Opening Entry">Opening Entry</option>
                      <option value="Adjustment Entry">Adjustment Entry</option>
                      <option value="Accrual Entry">Accrual Entry</option>
                      <option value="Depreciation">Depreciation</option>
                      <option value="Expense Allocation">Expense Allocation</option>
                      <option value="Correction Entry">Correction Entry</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Journal Date *</label>
                    <input
                      type="date"
                      required
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Reference Number</label>
                    <input
                      type="text"
                      placeholder="e.g. REF-2026-99"
                      value={formRefNo}
                      onChange={(e) => setFormRefNo(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>

                  <div className="col-span-3">
                    <label className="block text-[10px] font-extrabold uppercase text-slate-600 mb-1">Description</label>
                    <input
                      type="text"
                      placeholder="Journal entry reason or purpose..."
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>

                {/* Lines Builder */}
                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-slate-800 text-xs uppercase">Journal Lines (Unlimited Double-Entry)</span>
                    <button
                      type="button"
                      onClick={handleAddLine}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={14} /> Add Line
                    </button>
                  </div>

                  {formLines.map((line, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <div className="col-span-5">
                        <select
                          value={line.accountId}
                          onChange={(e) => {
                            const newL = [...formLines];
                            newL[idx].accountId = e.target.value;
                            setFormLines(newL);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border rounded-lg text-xs font-bold cursor-pointer"
                        >
                          <option value="">Select Account...</option>
                          {accounts.map((a) => (
                            <option key={a.id} value={a.id}>{a.accountCode} - {a.accountName}</option>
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
                            const newL = [...formLines];
                            newL[idx].debit = e.target.value;
                            setFormLines(newL);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border rounded-lg font-mono font-bold text-xs text-emerald-700"
                        />
                      </div>

                      <div className="col-span-3">
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Credit"
                          value={line.credit}
                          onChange={(e) => {
                            const newL = [...formLines];
                            newL[idx].credit = e.target.value;
                            setFormLines(newL);
                          }}
                          className="w-full px-2.5 py-1.5 bg-white border rounded-lg font-mono font-bold text-xs text-blue-700"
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
                    isBalanced ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-rose-50 border-rose-200 text-rose-900"
                  }`}>
                    <div className="flex items-center gap-2">
                      {isBalanced ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-rose-600" />}
                      <span>{isBalanced ? "Double-Entry BALANCED" : "Double-Entry UNBALANCED"}</span>
                    </div>
                    <div className="font-mono">
                      Total Debit: {currencySymbol}{totalDebit.toFixed(2)} | Total Credit: {currencySymbol}{totalCredit.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-4 border-t border-slate-100">
                  <label className="flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formSubmitDirectly}
                      onChange={(e) => setFormSubmitDirectly(e.target.checked)}
                      className="w-4 h-4 rounded text-emerald-600 focus:ring-violet-500"
                    />
                    <span>Submit for Manager Approval immediately</span>
                  </label>

                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setCreateModalOpen(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!isBalanced}
                      className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md disabled:opacity-50 cursor-pointer"
                    >
                      Save Journal Entry
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── VIEW JOURNAL DETAILS MODAL ─────────────────────────────────────── */}
        {viewJournal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div>
                  <div className="font-mono font-black text-slate-900 text-lg">{viewJournal.journalNumber}</div>
                  <div className="text-xs text-slate-500">{viewJournal.journalType} • Date: {viewJournal.journalDate}</div>
                </div>
                <button onClick={() => setViewJournal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1">
                  <div className="font-extrabold text-slate-900">Description: {viewJournal.description || "—"}</div>
                  <div className="text-slate-500">Created by: {viewJournal.createdByName} | Status: <span className="font-bold">{viewJournal.status}</span></div>
                </div>

                <div className="space-y-2">
                  <span className="font-extrabold text-slate-800 uppercase text-[10px]">Journal Entry Lines ({viewJournal.lines.length})</span>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                        <tr>
                          <th className="p-2.5">Account Code & Name</th>
                          <th className="p-2.5 text-right">Debit</th>
                          <th className="p-2.5 text-right">Credit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {viewJournal.lines.map((l, i) => (
                          <tr key={i}>
                            <td className="p-2.5 font-bold text-slate-900">{l.accountCode} - {l.accountName}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{l.debit > 0 ? `${currencySymbol}${l.debit.toFixed(2)}` : "—"}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-blue-700">{l.credit > 0 ? `${currencySymbol}${l.credit.toFixed(2)}` : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button onClick={() => setViewJournal(null)} className="px-5 py-2 bg-slate-900 text-white font-bold rounded-xl">
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── REVERSAL MODAL ───────────────────────────────────────────────── */}
        {reversalJournal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-rose-900 text-base flex items-center gap-2">
                  <RotateCcw size={20} className="text-rose-600" />
                  <span>Reverse Journal Entry #{reversalJournal.journalNumber}</span>
                </h3>
                <button onClick={() => setReversalJournal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleReverseSubmit} className="space-y-3 text-xs">
                <p className="text-slate-600">
                  Reversing will automatically create a reversing journal entry with inverted debits/credits and update the General Ledger.
                </p>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reversal Reason *</label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Provide official reason for reversing this journal..."
                    value={reversalReason}
                    onChange={(e) => setReversalReason(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setReversalJournal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl">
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

        </div>
      </div>
    </SidebarLayout>
  );
}
