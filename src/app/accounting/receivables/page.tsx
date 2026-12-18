"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  CreditCard,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  DollarSign,
  Send,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  UserCheck,
  Ban,
  Calendar,
  Layers,
  Building2,
  SlidersHorizontal,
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

interface ReceivableItem {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  invoiceId?: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  creditTerms: string;
  invoiceAmount: number;
  amountPaid: number;
  amountOutstanding: number;
  currency: string;
  status: string;
  agingDays: number;
  lastPaymentDate?: string | null;
  lastReminderDate?: string | null;
  collectionStatus: string;
  notes: string;
}

interface ReceivablesSummary {
  totalReceivables: number;
  totalOverdue: number;
  todaysCollections: number;
  outstandingTotal: number;
  badDebtTotal: number;
  openCount: number;
}

export default function AccountsReceivablePage() {
  return (
    <PermissionGuard permission="receivables.view">
      <AccountsReceivableContent />
    </PermissionGuard>
  );
}

function AccountsReceivableContent() {
  const [summary, setSummary] = useState<ReceivablesSummary>({
    totalReceivables: 0,
    totalOverdue: 0,
    todaysCollections: 0,
    outstandingTotal: 0,
    badDebtTotal: 0,
    openCount: 0,
  });

  const [receivables, setReceivables] = useState<ReceivableItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Customers & Aging
  const [customers, setCustomers] = useState<{ id: string; name: string; phone?: string; outstandingCredit?: number }[]>([]);
  const [agingData, setAgingData] = useState<any>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterCustomer, setFilterCustomer] = useState("All");
  const [filterAging, setFilterAging] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modals
  const [activeModal, setActiveModal] = useState<"payment" | "writeoff" | "aging" | null>(null);

  // Selected Receivable for Actions
  const [selectedReceivable, setSelectedReceivable] = useState<ReceivableItem | null>(null);

  // Payment Form State
  const [payCustomerId, setPayCustomerId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");
  const [payRefNo, setPayRefNo] = useState("");
  const [payRemarks, setPayRemarks] = useState("");

  // Writeoff Form State
  const [writeOffAmt, setWriteOffAmt] = useState("");
  const [writeOffReason, setWriteOffReason] = useState("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchReceivablesData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (filterCustomer !== "All") params.append("customerId", filterCustomer);
      if (filterAging !== "All") params.append("aging", filterAging);

      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const [rRes, cRes, aRes] = await Promise.all([
        fetch(`/api/receivables?${params}`),
        fetch("/api/customers"),
        fetch("/api/receivables/aging"),
      ]);

      if (!rRes.ok) throw new Error("Failed to fetch Accounts Receivable data");

      const data = await rRes.json();
      setReceivables(data.receivables || []);
      setSummary(data.summary || {});
      setTotalCount(data.total || 0);

      if (cRes.ok) {
        const cData = await cRes.json();
        setCustomers(cData.customers || cData || []);
      }

      if (aRes.ok) {
        const agData = await aRes.json();
        setAgingData(agData);
      }
    } catch (err: any) {
      console.error("Fetch Receivables Error:", err);
      setError(err?.message || "Failed to load Accounts Receivable");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterStatus, filterCustomer, filterAging, currentPage, pageSize]);

  useEffect(() => {
    fetchReceivablesData();
  }, [fetchReceivablesData]);

  const handleOpenPayment = (r?: ReceivableItem) => {
    if (r) {
      setSelectedReceivable(r);
      setPayCustomerId(r.customerId);
      setPayAmount(String(r.amountOutstanding));
    } else {
      setSelectedReceivable(null);
      setPayCustomerId(customers[0]?.id || "");
      setPayAmount("0");
    }
    setPayMethod("Cash");
    setPayRefNo("");
    setPayRemarks("");
    setActiveModal("payment");
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(payAmount);
    if (!payCustomerId) return triggerToast("Customer selection is required", "error");
    if (isNaN(amt) || amt <= 0) return triggerToast("Payment amount must be greater than zero", "error");

    try {
      const res = await fetch("/api/receivables/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: payCustomerId,
          amount: amt,
          paymentMethod: payMethod,
          referenceNumber: payRefNo.trim() || undefined,
          remarks: payRemarks.trim() || undefined,
          receivableId: selectedReceivable ? selectedReceivable.id : undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to process customer payment");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchReceivablesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleOpenWriteOff = (r: ReceivableItem) => {
    setSelectedReceivable(r);
    setWriteOffAmt(String(r.amountOutstanding));
    setWriteOffReason("Uncollectible customer bad debt");
    setActiveModal("writeoff");
  };

  const handleWriteOffSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReceivable) return;
    if (!writeOffReason.trim()) return triggerToast("Write off reason is required", "error");

    try {
      const res = await fetch("/api/receivables/writeoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receivableId: selectedReceivable.id,
          amount: parseFloat(writeOffAmt) || selectedReceivable.amountOutstanding,
          reason: writeOffReason.trim(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to write off invoice");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchReceivablesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleSendReminder = async (r: ReceivableItem) => {
    try {
      const res = await fetch("/api/receivables/reminder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receivableId: r.id, channel: "In-App" }),
      });

      if (!res.ok) throw new Error("Failed to send payment reminder");
      triggerToast(`Payment reminder sent to ${r.customerName} for Invoice #${r.invoiceNumber}.`, "info");
      fetchReceivablesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    window.open("/api/receivables/reports?type=ar&format=csv", "_blank");
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case "Open":
        return "bg-blue-100 text-blue-900 border-blue-300 font-bold";
      case "Partially Paid":
        return "bg-amber-100 text-amber-900 border-amber-300 font-bold";
      case "Paid":
        return "bg-emerald-100 text-emerald-900 border-emerald-300 font-bold";
      case "Overdue":
        return "bg-rose-100 text-rose-900 border-rose-300 font-bold";
      case "Written Off":
        return "bg-slate-900 text-white border-slate-700 font-bold";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Accounts Receivable (AR)</>} subtitle={<>Credit sales tracking, payment collection & auto-allocation, aging buckets, reminders, and bad debt write-offs.</>}>
          <button
              onClick={fetchReceivablesData}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh</span>
            </button><button
              onClick={() => setActiveModal("aging")}
              className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-xl text-xs font-black flex items-center gap-1.5 border border-indigo-200 transition-colors cursor-pointer"
            >
              <Clock size={15} />
              <span>Aging Analysis</span>
            </button><button
              onClick={handleExportCsv}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button><CanDo permission="receivables.payment">
              <button
                onClick={() => handleOpenPayment()}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Receive Payment</span>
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
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Total Receivables</span>
            <div className="text-xl font-black text-white font-mono">{currencySymbol}{summary.totalReceivables.toFixed(2)}</div>
            <p className="text-[9px] text-slate-400 font-semibold">Cumulative Credit Invoices</p>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-800 tracking-wider">Outstanding Balance</span>
            <div className="text-xl font-black text-emerald-950 font-mono">{currencySymbol}{summary.outstandingTotal.toFixed(2)}</div>
            <p className="text-[9px] text-emerald-800 font-bold">{summary.openCount} Open Invoices</p>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-rose-800 tracking-wider">Overdue Receivables</span>
            <div className="text-xl font-black text-rose-950 font-mono">{currencySymbol}{summary.totalOverdue.toFixed(2)}</div>
            <p className="text-[9px] text-rose-800 font-bold">Past Due Date</p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-blue-800 tracking-wider">Today's Collections</span>
            <div className="text-xl font-black text-blue-950 font-mono">{currencySymbol}{summary.todaysCollections.toFixed(2)}</div>
            <p className="text-[9px] text-blue-800 font-semibold">Collected Today</p>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-amber-900 tracking-wider">Bad Debt (Written Off)</span>
            <div className="text-xl font-black text-amber-950 font-mono">{currencySymbol}{summary.badDebtTotal.toFixed(2)}</div>
            <p className="text-[9px] text-amber-800 font-semibold">Written Off Invoices</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-indigo-800 tracking-wider">Auto Allocation</span>
            <div className="text-xl font-black text-indigo-950 font-mono">FIFO</div>
            <p className="text-[9px] text-indigo-800 font-semibold">Oldest Invoice First</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Invoice #, Customer Name, Phone..."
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
              <option value="Open">Open</option>
              <option value="Partially Paid">Partially Paid</option>
              <option value="Paid">Paid</option>
              <option value="Overdue">Overdue</option>
              <option value="Written Off">Written Off</option>
            </select>

            <select
              value={filterAging}
              onChange={(e) => { setFilterAging(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Aging Buckets</option>
              <option value="Current">Current (Due Today)</option>
              <option value="1-30">1-30 Days Overdue</option>
              <option value="31-60">31-60 Days Overdue</option>
              <option value="61-90">61-90 Days Overdue</option>
              <option value="91-180">91-180 Days Overdue</option>
              <option value="180+">180+ Days Overdue</option>
            </select>
          </div>
        </div>

        {/* Receivables Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Invoice No & Customer</th>
                    <th className="py-3.5 px-4">Invoice & Due Date</th>
                    <th className="py-3.5 px-4">Credit Terms</th>
                    <th className="py-3.5 px-4 text-right">Invoice Amount</th>
                    <th className="py-3.5 px-4 text-right">Amount Paid</th>
                    <th className="py-3.5 px-4 text-right">Outstanding</th>
                    <th className="py-3.5 px-4 text-center">Aging Days</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {receivables.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-xs">{r.invoiceNumber}</div>
                        <div className="font-extrabold text-slate-800 text-xs">{r.customerName}</div>
                        <div className="text-[10px] text-slate-400 font-semibold">{r.customerPhone}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-700 text-xs">{r.invoiceDate}</div>
                        <div className={`font-mono text-[10px] font-bold ${r.status === "Overdue" ? "text-rose-600" : "text-slate-400"}`}>
                          Due: {r.dueDate}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-semibold text-slate-700">{r.creditTerms}</td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {currencySymbol}{r.invoiceAmount.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {currencySymbol}{r.amountPaid.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                        {currencySymbol}{r.amountOutstanding.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-center font-mono">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.agingDays > 60 ? "bg-rose-100 text-rose-800" :
                          r.agingDays > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                        }`}>
                          {r.agingDays} d
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${getStatusBadgeClass(r.status)}`}>
                          {r.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {r.amountOutstanding > 0 && (
                            <CanDo permission="receivables.payment">
                              <button
                                onClick={() => handleOpenPayment(r)}
                                className="px-2 py-1 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-extrabold rounded-lg transition-colors cursor-pointer"
                                title="Receive Payment for this Invoice"
                              >
                                Pay
                              </button>
                            </CanDo>
                          )}

                          {r.amountOutstanding > 0 && (
                            <button
                              onClick={() => handleSendReminder(r)}
                              className="p-1.5 hover:bg-slate-100 text-slate-600 rounded-lg transition-colors cursor-pointer"
                              title="Send Reminder"
                            >
                              <Send size={14} />
                            </button>
                          )}

                          {r.amountOutstanding > 0 && (
                            <CanDo permission="receivables.writeoff">
                              <button
                                onClick={() => handleOpenWriteOff(r)}
                                className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                                title="Write Off Invoice"
                              >
                                <Ban size={14} />
                              </button>
                            </CanDo>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {receivables.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <CreditCard size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No Accounts Receivable invoices match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {receivables.length} of {totalCount} receivables</span>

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
                  disabled={receivables.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── RECEIVE PAYMENT MODAL ───────────────────────────────────────── */}
        {activeModal === "payment" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <CreditCard size={20} className="text-emerald-600" />
                  <span>Receive Customer Payment</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handlePaymentSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Select Customer *</label>
                  <select
                    value={payCustomerId}
                    onChange={(e) => setPayCustomerId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    <option value="">Choose Customer...</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ""}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Payment Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Payment Method *</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cheque">Cheque</option>
                      <option value="UPI">UPI</option>
                      <option value="Credit Card">Credit Card</option>
                      <option value="Debit Card">Debit Card</option>
                      <option value="Wallet">Wallet</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reference / Transaction Number</label>
                  <input
                    type="text"
                    placeholder="e.g. UPI-123456789"
                    value={payRefNo}
                    onChange={(e) => setPayRefNo(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Remarks</label>
                  <textarea
                    rows={2}
                    placeholder="Payment notes or cheque details..."
                    value={payRemarks}
                    onChange={(e) => setPayRemarks(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-900 text-[11px] font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>Payments are automatically allocated to open invoices via FIFO (Oldest First) and posted to GL.</span>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Confirm & Post Receipt
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── WRITE OFF MODAL ──────────────────────────────────────────────── */}
        {activeModal === "writeoff" && selectedReceivable && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-rose-900 text-base flex items-center gap-2">
                  <Ban size={20} className="text-rose-600" />
                  <span>Write Off Invoice #{selectedReceivable.invoiceNumber}</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleWriteOffSubmit} className="space-y-3 text-xs">
                <p className="text-slate-600">
                  Writing off bad debt will mark invoice as settled, reduce customer outstanding credit, and automatically post a GL entry to <strong className="text-slate-900">Bad Debt Expense (5900)</strong>.
                </p>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Write Off Amount *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={writeOffAmt}
                    onChange={(e) => setWriteOffAmt(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-rose-700"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Official Reason *</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Provide justification for bad debt write-off..."
                    value={writeOffReason}
                    onChange={(e) => setWriteOffReason(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-rose-900 hover:bg-rose-950 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Execute Write Off
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── AGING ANALYSIS MODAL ──────────────────────────────────────────── */}
        {activeModal === "aging" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full border border-slate-100 p-6 space-y-4 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Clock size={20} className="text-indigo-600" />
                  <span>Accounts Receivable Aging Analysis Summary</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {agingData && (
                <div className="space-y-4 overflow-y-auto flex-1 text-xs">
                  {/* Aging Overview Widgets */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    <div className="p-3 bg-slate-50 border rounded-xl text-center">
                      <span className="block text-[9px] font-bold text-slate-500 uppercase">Current</span>
                      <span className="font-mono font-bold text-slate-900 text-sm">{currencySymbol}{agingData.summary.totalCurrent.toFixed(2)}</span>
                    </div>

                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-center">
                      <span className="block text-[9px] font-bold text-amber-800 uppercase">1 - 30 Days</span>
                      <span className="font-mono font-bold text-amber-950 text-sm">{currencySymbol}{agingData.summary.total1_30.toFixed(2)}</span>
                    </div>

                    <div className="p-3 bg-amber-100 border border-amber-300 rounded-xl text-center">
                      <span className="block text-[9px] font-bold text-amber-900 uppercase">31 - 60 Days</span>
                      <span className="font-mono font-bold text-amber-950 text-sm">{currencySymbol}{agingData.summary.total31_60.toFixed(2)}</span>
                    </div>

                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-center">
                      <span className="block text-[9px] font-bold text-rose-800 uppercase">61 - 90 Days</span>
                      <span className="font-mono font-bold text-rose-950 text-sm">{currencySymbol}{agingData.summary.total61_90.toFixed(2)}</span>
                    </div>

                    <div className="p-3 bg-rose-100 border border-rose-300 rounded-xl text-center">
                      <span className="block text-[9px] font-bold text-rose-900 uppercase">91 - 180 Days</span>
                      <span className="font-mono font-bold text-rose-950 text-sm">{currencySymbol}{agingData.summary.total91_180.toFixed(2)}</span>
                    </div>

                    <div className="p-3 bg-rose-950 text-white rounded-xl text-center">
                      <span className="block text-[9px] font-bold text-rose-300 uppercase">180+ Days</span>
                      <span className="font-mono font-bold text-rose-200 text-sm">{currencySymbol}{agingData.summary.total180Plus.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Customer Aging Breakdown Table */}
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                        <tr>
                          <th className="p-3">Customer Name</th>
                          <th className="p-3 text-right">Current</th>
                          <th className="p-3 text-right">1-30 Days</th>
                          <th className="p-3 text-right">31-60 Days</th>
                          <th className="p-3 text-right">61-90 Days</th>
                          <th className="p-3 text-right">91-180 Days</th>
                          <th className="p-3 text-right">180+ Days</th>
                          <th className="p-3 text-right">Total Outstanding</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {agingData.customers.map((c: any) => (
                          <tr key={c.customerId} className="hover:bg-slate-50">
                            <td className="p-3 font-bold text-slate-900">{c.customerName}</td>
                            <td className="p-3 text-right font-mono text-slate-700">{c.current > 0 ? `${currencySymbol}${c.current.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-amber-700">{c.days1_30 > 0 ? `${currencySymbol}${c.days1_30.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-amber-800">{c.days31_60 > 0 ? `${currencySymbol}${c.days31_60.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-rose-700">{c.days61_90 > 0 ? `${currencySymbol}${c.days61_90.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-rose-800">{c.days91_180 > 0 ? `${currencySymbol}${c.days91_180.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-rose-950 font-bold">{c.days180Plus > 0 ? `${currencySymbol}${c.days180Plus.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono font-black text-slate-900">{currencySymbol}{c.totalOutstanding.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-5 py-2 bg-slate-900 text-white font-bold rounded-xl">
                  Close Aging Report
                </button>
              </div>
            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
