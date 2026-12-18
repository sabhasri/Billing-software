"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  Receipt,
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
  Building2,
  Calendar,
  Layers,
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

interface PayableItem {
  id: string;
  supplierId: string;
  supplierName: string;
  supplierPhone: string;
  purchaseId?: string;
  billNumber: string;
  billDate: string;
  dueDate: string;
  creditTerms: string;
  billAmount: number;
  amountPaid: number;
  amountOutstanding: number;
  currency: string;
  status: string;
  agingDays: number;
  lastPaymentDate?: string | null;
  notes: string;
}

interface PayablesSummary {
  totalPayables: number;
  totalOverdue: number;
  todaysPayments: number;
  outstandingTotal: number;
  openCount: number;
}

export default function AccountsPayablePage() {
  return (
    <PermissionGuard permission="payables.view">
      <AccountsPayableContent />
    </PermissionGuard>
  );
}

function AccountsPayableContent() {
  const [summary, setSummary] = useState<PayablesSummary>({
    totalPayables: 0,
    totalOverdue: 0,
    todaysPayments: 0,
    outstandingTotal: 0,
    openCount: 0,
  });

  const [payables, setPayables] = useState<PayableItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Suppliers & Aging
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; phone?: string }[]>([]);
  const [agingData, setAgingData] = useState<any>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterSupplier, setFilterSupplier] = useState("All");
  const [filterAging, setFilterAging] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modals
  const [activeModal, setActiveModal] = useState<"createBill" | "payment" | "aging" | null>(null);
  const [selectedPayable, setSelectedPayable] = useState<PayableItem | null>(null);

  // Create Bill Form State
  const [billSupplierId, setBillSupplierId] = useState("");
  const [billNumberInput, setBillNumberInput] = useState("");
  const [billDateInput, setBillDateInput] = useState(new Date().toISOString().split("T")[0]);
  const [billCreditTerms, setBillCreditTerms] = useState("30 Days");
  const [billAmountInput, setBillAmountInput] = useState("");
  const [billNotes, setBillNotes] = useState("");

  // Payment Form State
  const [paySupplierId, setPaySupplierId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Bank Transfer");
  const [payRefNo, setPayRefNo] = useState("");
  const [payRemarks, setPayRemarks] = useState("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchPayablesData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (filterSupplier !== "All") params.append("supplierId", filterSupplier);
      if (filterAging !== "All") params.append("aging", filterAging);

      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const [pRes, sRes, aRes] = await Promise.all([
        fetch(`/api/payables?${params}`),
        fetch("/api/suppliers"),
        fetch("/api/payables/aging"),
      ]);

      if (!pRes.ok) throw new Error("Failed to fetch Accounts Payable data");

      const data = await pRes.json();
      setPayables(data.payables || []);
      setSummary(data.summary || {});
      setTotalCount(data.total || 0);

      if (sRes.ok) {
        const supData = await sRes.json();
        const sList = supData.suppliers || supData || [];
        setSuppliers(sList);
        if (sList.length > 0 && !billSupplierId) {
          setBillSupplierId(sList[0].id);
        }
      }

      if (aRes.ok) {
        const agData = await aRes.json();
        setAgingData(agData);
      }
    } catch (err: any) {
      console.error("Fetch Payables Error:", err);
      setError(err?.message || "Failed to load Accounts Payable");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterStatus, filterSupplier, filterAging, currentPage, pageSize, billSupplierId]);

  useEffect(() => {
    fetchPayablesData();
  }, [fetchPayablesData]);

  const handleOpenCreateBill = () => {
    setBillSupplierId(suppliers[0]?.id || "");
    setBillNumberInput(`BILL-${Date.now().toString().slice(-6)}`);
    setBillDateInput(new Date().toISOString().split("T")[0]);
    setBillCreditTerms("30 Days");
    setBillAmountInput("0");
    setBillNotes("");
    setActiveModal("createBill");
  };

  const handleCreateBillSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bAmt = parseFloat(billAmountInput);
    if (!billSupplierId) return triggerToast("Supplier is required", "error");
    if (!billNumberInput.trim()) return triggerToast("Bill Number is required", "error");
    if (isNaN(bAmt) || bAmt <= 0) return triggerToast("Bill Amount must be greater than zero", "error");

    try {
      const res = await fetch("/api/payables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: billSupplierId,
          billNumber: billNumberInput.trim(),
          billDate: billDateInput,
          creditTerms: billCreditTerms,
          billAmount: bAmt,
          notes: billNotes.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create supplier bill");
      }

      triggerToast(`Supplier bill #${billNumberInput} created & posted to GL successfully!`, "success");
      setActiveModal(null);
      fetchPayablesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleOpenPayment = (p?: PayableItem) => {
    if (p) {
      setSelectedPayable(p);
      setPaySupplierId(p.supplierId);
      setPayAmount(String(p.amountOutstanding));
    } else {
      setSelectedPayable(null);
      setPaySupplierId(suppliers[0]?.id || "");
      setPayAmount("0");
    }
    setPayMethod("Bank Transfer");
    setPayRefNo("");
    setPayRemarks("");
    setActiveModal("payment");
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(payAmount);
    if (!paySupplierId) return triggerToast("Supplier selection is required", "error");
    if (isNaN(amt) || amt <= 0) return triggerToast("Payment amount must be greater than zero", "error");

    try {
      const res = await fetch("/api/payables/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: paySupplierId,
          amount: amt,
          paymentMethod: payMethod,
          referenceNumber: payRefNo.trim() || undefined,
          remarks: payRemarks.trim() || undefined,
          payableId: selectedPayable ? selectedPayable.id : undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to process supplier payment");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchPayablesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    window.open("/api/payables/reports?type=ap&format=csv", "_blank");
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
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Accounts Payable (AP)</>} subtitle={<>Purchase bills, supplier payables tracking, payment disbursals & FIFO auto-allocation, aging buckets, and GL integration.</>}>
          <button
              onClick={fetchPayablesData}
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
            </button><CanDo permission="payables.payment">
              <button
                onClick={() => handleOpenPayment()}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <DollarSign size={16} />
                <span>Make Supplier Payment</span>
              </button>
            </CanDo><CanDo permission="payables.create">
              <button
                onClick={handleOpenCreateBill}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md cursor-pointer"
              >
                <Plus size={16} />
                <span>Create Purchase Bill</span>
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
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Total Payables</span>
            <div className="text-xl font-black text-white font-mono">{currencySymbol}{summary.totalPayables.toFixed(2)}</div>
            <p className="text-[9px] text-slate-400 font-semibold">Cumulative Supplier Bills</p>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-rose-800 tracking-wider">Outstanding Payable</span>
            <div className="text-xl font-black text-rose-950 font-mono">{currencySymbol}{summary.outstandingTotal.toFixed(2)}</div>
            <p className="text-[9px] text-rose-800 font-bold">{summary.openCount} Open Bills</p>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-amber-900 tracking-wider">Overdue Payables</span>
            <div className="text-xl font-black text-amber-950 font-mono">{currencySymbol}{summary.totalOverdue.toFixed(2)}</div>
            <p className="text-[9px] text-amber-800 font-bold">Past Due Date</p>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-800 tracking-wider">Today's Disbursals</span>
            <div className="text-xl font-black text-emerald-950 font-mono">{currencySymbol}{summary.todaysPayments.toFixed(2)}</div>
            <p className="text-[9px] text-emerald-800 font-semibold">Paid Today</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-indigo-800 tracking-wider">Auto Disbursal</span>
            <div className="text-xl font-black text-indigo-950 font-mono">FIFO</div>
            <p className="text-[9px] text-indigo-800 font-semibold">Oldest Bill First</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Bill #, Supplier Name, Phone..."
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

        {/* Payables Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Bill No & Supplier</th>
                    <th className="py-3.5 px-4">Bill & Due Date</th>
                    <th className="py-3.5 px-4">Credit Terms</th>
                    <th className="py-3.5 px-4 text-right">Bill Amount</th>
                    <th className="py-3.5 px-4 text-right">Amount Paid</th>
                    <th className="py-3.5 px-4 text-right">Outstanding</th>
                    <th className="py-3.5 px-4 text-center">Aging Days</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {payables.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-xs">{p.billNumber}</div>
                        <div className="font-extrabold text-slate-800 text-xs">{p.supplierName}</div>
                        <div className="text-[10px] text-slate-400 font-semibold">{p.supplierPhone}</div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono text-slate-700 text-xs">{p.billDate}</div>
                        <div className={`font-mono text-[10px] font-bold ${p.status === "Overdue" ? "text-rose-600" : "text-slate-400"}`}>
                          Due: {p.dueDate}
                        </div>
                      </td>

                      <td className="py-3 px-4 font-semibold text-slate-700">{p.creditTerms}</td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {currencySymbol}{p.billAmount.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                        {currencySymbol}{p.amountPaid.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                        {currencySymbol}{p.amountOutstanding.toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-center font-mono">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.agingDays > 60 ? "bg-rose-100 text-rose-800" :
                          p.agingDays > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                        }`}>
                          {p.agingDays} d
                        </span>
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${getStatusBadgeClass(p.status)}`}>
                          {p.status}
                        </span>
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {p.amountOutstanding > 0 && (
                            <CanDo permission="payables.payment">
                              <button
                                onClick={() => handleOpenPayment(p)}
                                className="px-2.5 py-1 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-extrabold rounded-lg transition-colors cursor-pointer"
                                title="Make Disbursal for this Bill"
                              >
                                Disburse Payment
                              </button>
                            </CanDo>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {payables.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <Receipt size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No Accounts Payable bills match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {payables.length} of {totalCount} payables</span>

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
                  disabled={payables.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── CREATE PURCHASE BILL MODAL ────────────────────────────────────── */}
        {activeModal === "createBill" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Receipt size={20} className="text-slate-800" />
                  <span>Create Purchase Bill (Payable)</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateBillSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Select Supplier *</label>
                  <select
                    value={billSupplierId}
                    onChange={(e) => setBillSupplierId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} {s.phone ? `(${s.phone})` : ""}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Bill Number *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. BILL-99210"
                      value={billNumberInput}
                      onChange={(e) => setBillNumberInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Credit Terms *</label>
                    <select
                      value={billCreditTerms}
                      onChange={(e) => setBillCreditTerms(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Immediate">Immediate</option>
                      <option value="7 Days">7 Days</option>
                      <option value="15 Days">15 Days</option>
                      <option value="30 Days">30 Days</option>
                      <option value="45 Days">45 Days</option>
                      <option value="60 Days">60 Days</option>
                      <option value="90 Days">90 Days</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Bill Date *</label>
                    <input
                      type="date"
                      required
                      value={billDateInput}
                      onChange={(e) => setBillDateInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Bill Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={billAmountInput}
                      onChange={(e) => setBillAmountInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Bill remarks or PO reference..."
                    value={billNotes}
                    onChange={(e) => setBillNotes(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="p-3 bg-slate-100 rounded-xl border border-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>Bills automatically post to GL: Debit 1200/5000, Credit 2000 Accounts Payable.</span>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Save Purchase Bill
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── MAKE SUPPLIER PAYMENT MODAL ───────────────────────────────────── */}
        {activeModal === "payment" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <DollarSign size={20} className="text-emerald-600" />
                  <span>Make Supplier Disbursal Payment</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handlePaymentSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Select Supplier *</label>
                  <select
                    value={paySupplierId}
                    onChange={(e) => setPaySupplierId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    <option value="">Choose Supplier...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name} {s.phone ? `(${s.phone})` : ""}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Disbursal Amount *</label>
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
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Credit Card">Credit Card</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reference / UTR Number</label>
                  <input
                    type="text"
                    placeholder="e.g. UTR-99887766"
                    value={payRefNo}
                    onChange={(e) => setPayRefNo(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Remarks</label>
                  <textarea
                    rows={2}
                    placeholder="Payment remarks or cheque details..."
                    value={payRemarks}
                    onChange={(e) => setPayRemarks(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-900 text-[11px] font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>Disbursals automatically allocate to open bills via FIFO (Oldest First) and post to GL: Debit 2000, Credit 1000/1010.</span>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Confirm & Post Disbursal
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
                  <span>Accounts Payable Aging Analysis Summary</span>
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

                  {/* Supplier Aging Breakdown Table */}
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                        <tr>
                          <th className="p-3">Supplier Name</th>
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
                        {agingData.suppliers.map((s: any) => (
                          <tr key={s.supplierId} className="hover:bg-slate-50">
                            <td className="p-3 font-bold text-slate-900">{s.supplierName}</td>
                            <td className="p-3 text-right font-mono text-slate-700">{s.current > 0 ? `${currencySymbol}${s.current.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-amber-700">{s.days1_30 > 0 ? `${currencySymbol}${s.days1_30.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-amber-800">{s.days31_60 > 0 ? `${currencySymbol}${s.days31_60.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-rose-700">{s.days61_90 > 0 ? `${currencySymbol}${s.days61_90.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-rose-800">{s.days91_180 > 0 ? `${currencySymbol}${s.days91_180.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono text-rose-950 font-bold">{s.days180Plus > 0 ? `${currencySymbol}${s.days180Plus.toFixed(2)}` : "—"}</td>
                            <td className="p-3 text-right font-mono font-black text-slate-900">{currencySymbol}{s.totalOutstanding.toFixed(2)}</td>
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
