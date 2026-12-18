"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  CreditCard,
  Plus,
  Search,
  RefreshCw,
  Download,
  CheckCircle2,
  XCircle,
  Clock,
  Eye,
  Building2,
  Calendar,
  FileText,
  Printer,
  X,
  DollarSign,
  Send,
  Layers,
  ArrowUpRight
} from "lucide-react";

export default function SupplierPaymentsPage() {
  return (
    <PermissionGuard permission="purchases.view">
      <SupplierPaymentsContent />
    </PermissionGuard>
  );
}

function SupplierPaymentsContent() {
  const [payments, setPayments] = useState<any[]>([]);
  const [summary, setSummary] = useState({ totalCount: 0, totalAmount: 0, todayAmount: 0 });
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [bankAccounts, setBankAccounts] = useState<any[]>([]);
  const [openPayables, setOpenPayables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedSupplier, setSelectedSupplier] = useState("All");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("All");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modals
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<any | null>(null);

  // Form State
  const [form, setForm] = useState({
    supplierId: "",
    paymentDate: new Date().toISOString().split("T")[0],
    paymentMethod: "Bank Transfer",
    paymentReference: "",
    bankAccountId: "",
    totalAmount: "",
    remarks: "",
    status: "Posted" as "Draft" | "Pending Approval" | "Approved" | "Posted",
    allocations: [] as { payableId: string; billNumber: string; billAmount: number; outstandingAmount: number; allocatedAmount: number }[],
  });

  const [formLoading, setFormLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Metadata
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [supRes, bankRes] = await Promise.all([
          fetch("/api/suppliers"),
          fetch("/api/bank-accounts"),
        ]);

        if (supRes.ok) {
          const json = await supRes.json();
          const list = json.suppliers || json;
          setSuppliers(list.map((s: any) => ({ id: s.id, name: s.name })));
        }

        if (bankRes.ok) {
          const json = await bankRes.json();
          setBankAccounts(json.data || json || []);
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  // Fetch Payments List
  const fetchPayments = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (selectedSupplier !== "All") query.append("supplierId", selectedSupplier);
      if (paymentMethodFilter !== "All") query.append("paymentMethod", paymentMethodFilter);
      if (paymentStatusFilter !== "All") query.append("paymentStatus", paymentStatusFilter);
      if (startDate) query.append("startDate", startDate);
      if (endDate) query.append("endDate", endDate);

      const res = await fetch(`/api/supplier-payments?${query.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setPayments(json.data || []);
        if (json.summary) setSummary(json.summary);
      }
    } catch (err) {
      console.error("Fetch payments error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, [selectedSupplier, paymentMethodFilter, paymentStatusFilter, startDate, endDate]);

  // Load Open Payables when Supplier is selected in Form
  const handleSupplierChangeInForm = async (supplierId: string) => {
    setForm((prev) => ({ ...prev, supplierId, allocations: [], totalAmount: "" }));
    if (!supplierId) return;

    try {
      const res = await fetch(`/api/accounts-payable?supplierId=${supplierId}`);
      if (res.ok) {
        const json = await res.json();
        const list = json.payables || [];
        setOpenPayables(list);
        setForm((prev) => ({
          ...prev,
          allocations: list.map((p: any) => ({
            payableId: p.id,
            billNumber: p.billNumber,
            billAmount: p.billAmount,
            outstandingAmount: p.amountOutstanding,
            allocatedAmount: 0,
          })),
        }));
      }
    } catch (err) {
      console.error("Load payables error:", err);
    }
  };

  // Update allocation amount in grid
  const handleAllocationChange = (index: number, val: string) => {
    const num = parseFloat(val) || 0;
    setForm((prev) => {
      const updated = [...prev.allocations];
      const maxAllowed = updated[index].outstandingAmount;
      updated[index].allocatedAmount = Math.min(num, maxAllowed);
      
      const newTotal = updated.reduce((s, a) => s + a.allocatedAmount, 0);
      return {
        ...prev,
        allocations: updated,
        totalAmount: newTotal > 0 ? newTotal.toString() : prev.totalAmount,
      };
    });
  };

  // Submit New Payment
  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.supplierId) return triggerToast("Select a supplier", "error");

    const amt = parseFloat(form.totalAmount) || 0;
    if (amt <= 0) return triggerToast("Total payment amount must be greater than zero", "error");

    setFormLoading(true);
    try {
      const activeAllocations = form.allocations
        .filter((a) => a.allocatedAmount > 0)
        .map((a) => ({
          payableId: a.payableId,
          allocatedAmount: a.allocatedAmount,
        }));

      const res = await fetch("/api/supplier-payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: form.supplierId,
          paymentDate: form.paymentDate,
          paymentMethod: form.paymentMethod,
          paymentReference: form.paymentReference,
          bankAccountId: form.bankAccountId || undefined,
          totalAmount: amt,
          remarks: form.remarks,
          status: form.status,
          allocations: activeAllocations,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Payment creation failed");

      triggerToast(`Payment ${json.data.paymentNumber} recorded successfully!`, "success");
      setIsNewModalOpen(false);
      fetchPayments();
    } catch (err: any) {
      triggerToast(err.message || "Payment creation failed", "error");
    } finally {
      setFormLoading(false);
    }
  };

  // Cancel Payment
  const handleCancelPayment = async (paymentId: string) => {
    if (!confirm("Are you sure you want to cancel & reverse this supplier payment?")) return;

    try {
      const res = await fetch(`/api/supplier-payments/${paymentId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "User requested cancellation" }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Cancellation failed");

      triggerToast("Payment cancelled and financial entries reversed successfully.", "success");
      fetchPayments();
    } catch (err: any) {
      triggerToast(err.message || "Cancellation failed", "error");
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (payments.length === 0) return triggerToast("No payments to export", "info");
    const headers = ["Payment #", "Date", "Supplier", "Method", "Ref #", "Total Amount (₹)", "Allocated (₹)", "Status"];
    const rows = payments.map((p) => [
      `"${p.paymentNumber}"`,
      new Date(p.paymentDate).toLocaleDateString(),
      `"${p.supplier?.name}"`,
      `"${p.paymentMethod}"`,
      `"${p.paymentReference || ""}"`,
      p.totalAmount,
      p.allocatedAmount,
      p.paymentStatus,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Supplier_Payments_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported to CSV", "success");
  };

  return (
    <SidebarLayout title="Supplier Payment Management">
      <div className="bm-page">
        <PageHeader title="Supplier Payments" subtitle="Money paid to suppliers" />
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

        {/* Dashboard Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-blue-200 bg-blue-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">Total Payments (Credits)</span>
              <CreditCard size={16} className="text-blue-500" />
            </div>
            <p className="text-2xl font-black text-blue-950 mt-2">
              ₹{Number(summary.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Today's Payments</span>
              <ArrowUpRight size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-emerald-950 mt-2">
              ₹{Number(summary.todayAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-200 bg-purple-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">Total Payment Records</span>
              <Layers size={16} className="text-purple-500" />
            </div>
            <p className="text-2xl font-black text-purple-950 mt-2">{summary.totalCount || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Quick Action</span>
              <p className="text-xs text-slate-500 mt-1 font-semibold">Settle Outstanding Bills</p>
            </div>
            <button
              onClick={() => setIsNewModalOpen(true)}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20"
            >
              <Plus size={16} /> New Payment
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs w-full">
              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Supplier</label>
                <select
                  value={selectedSupplier}
                  onChange={(e) => setSelectedSupplier(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                >
                  <option value="All">All Suppliers</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Payment Method</label>
                <select
                  value={paymentMethodFilter}
                  onChange={(e) => setPaymentMethodFilter(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                >
                  <option value="All">All Methods</option>
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="UPI">UPI</option>
                  <option value="Cheque">Cheque</option>
                  <option value="NEFT">NEFT / RTGS</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Status</label>
                <select
                  value={paymentStatusFilter}
                  onChange={(e) => setPaymentStatusFilter(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                >
                  <option value="All">All Statuses</option>
                  <option value="Posted">Posted</option>
                  <option value="Approved">Approved</option>
                  <option value="Draft">Draft</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="flex items-end">
                <button
                  onClick={handleExportCSV}
                  className="w-full py-2.5 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 hover:bg-slate-50"
                >
                  <Download size={14} /> Export CSV
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Payments Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Payment #</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4">Method</th>
                  <th className="py-3.5 px-4">Reference #</th>
                  <th className="py-3.5 px-4 text-right">Total Amount (₹)</th>
                  <th className="py-3.5 px-4 text-right">Allocated (₹)</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Loading Supplier Payments...
                    </td>
                  </tr>
                ) : payments.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No supplier payments found. Click "New Payment" to record a payment.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-blue-600">{p.paymentNumber}</td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {new Date(p.paymentDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">{p.supplier?.name}</td>
                      <td className="py-3.5 px-4 font-bold text-slate-700">{p.paymentMethod}</td>
                      <td className="py-3.5 px-4 font-mono text-slate-500">{p.paymentReference || p.referenceNumber || "-"}</td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900">
                        ₹{Number(p.totalAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-emerald-600">
                        ₹{Number(p.allocatedAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.paymentStatus === "Posted" ? "bg-emerald-100 text-emerald-800" :
                          p.paymentStatus === "Cancelled" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                        }`}>
                          {p.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => { setSelectedPayment(p); setIsDetailModalOpen(true); }}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                            title="View Details"
                          >
                            <Eye size={16} />
                          </button>
                          {p.paymentStatus === "Posted" && (
                            <button
                              onClick={() => handleCancelPayment(p.id)}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                              title="Cancel & Reverse Payment"
                            >
                              <XCircle size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: New Supplier Payment */}
        {isNewModalOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl p-6 space-y-4 font-sans max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <CreditCard size={18} className="text-blue-600" /> Record Supplier Payment
                </h3>
                <button onClick={() => setIsNewModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitPayment} className="space-y-4 text-xs font-semibold">
                
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Select Supplier *</label>
                    <select
                      required
                      value={form.supplierId}
                      onChange={(e) => handleSupplierChangeInForm(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="">-- Select Supplier --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Payment Date *</label>
                    <input
                      type="date"
                      required
                      value={form.paymentDate}
                      onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Payment Method *</label>
                    <select
                      value={form.paymentMethod}
                      onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="Cheque">Cheque</option>
                      <option value="NEFT">NEFT / RTGS</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Bank Account</label>
                    <select
                      value={form.bankAccountId}
                      onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="">-- Main Cash/Bank --</option>
                      {bankAccounts.map((b) => (
                        <option key={b.id} value={b.id}>{b.bankName} ({b.accountNumber})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Reference / UTR #</label>
                    <input
                      type="text"
                      placeholder="UTR12345678"
                      value={form.paymentReference}
                      onChange={(e) => setForm({ ...form, paymentReference: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Total Payment Field */}
                <div>
                  <label className="block text-[10px] font-black uppercase text-blue-700 mb-1">Total Payment Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={form.totalAmount}
                    onChange={(e) => setForm({ ...form, totalAmount: e.target.value })}
                    className="w-full bg-blue-50 border border-blue-200 rounded-xl p-3 font-black text-blue-900 text-lg focus:outline-none"
                  />
                </div>

                {/* Outstanding Invoice Allocation Grid */}
                {form.supplierId && (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <h4 className="text-xs font-black uppercase text-slate-500">Invoice Allocation Grid</h4>
                    
                    {form.allocations.length === 0 ? (
                      <p className="text-slate-400 text-xs italic">No open payables found for this supplier. Payment will be treated as Advance Payment.</p>
                    ) : (
                      <div className="border border-slate-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                              <th className="p-2">Bill #</th>
                              <th className="p-2 text-right">Bill Amount</th>
                              <th className="p-2 text-right">Outstanding</th>
                              <th className="p-2 text-right w-36">Amount Paying (₹)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {form.allocations.map((a, idx) => (
                              <tr key={a.payableId} className="hover:bg-slate-50">
                                <td className="p-2 font-mono font-bold text-slate-900">{a.billNumber}</td>
                                <td className="p-2 text-right font-semibold">₹{a.billAmount.toFixed(2)}</td>
                                <td className="p-2 text-right font-bold text-rose-700">₹{a.outstandingAmount.toFixed(2)}</td>
                                <td className="p-2 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    max={a.outstandingAmount}
                                    value={a.allocatedAmount || ""}
                                    onChange={(e) => handleAllocationChange(idx, e.target.value)}
                                    className="w-full bg-white border border-slate-300 rounded-lg p-1 text-right font-bold text-blue-600 focus:outline-none"
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsNewModalOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={formLoading}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20"
                  >
                    {formLoading && <RefreshCw size={14} className="animate-spin" />}
                    Confirm & Post Payment
                  </button>
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Modal: View Payment Details */}
        {isDetailModalOpen && selectedPayment && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-xl p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-black text-slate-900 text-base">{selectedPayment.paymentNumber}</h3>
                  <p className="text-xs text-slate-500 font-mono">Supplier: {selectedPayment.supplier?.name}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => window.print()} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 font-bold text-xs rounded-xl flex items-center gap-1">
                    <Printer size={14} /> Print
                  </button>
                  <button onClick={() => setIsDetailModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 bg-slate-50 p-3 rounded-xl">
                  <div>
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Total Payment</span>
                    <p className="text-base font-black text-slate-900">₹{Number(selectedPayment.totalAmount).toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Payment Method</span>
                    <p className="text-sm font-bold text-blue-700">{selectedPayment.paymentMethod}</p>
                  </div>
                </div>

                {selectedPayment.allocations?.length > 0 && (
                  <div>
                    <h4 className="font-bold text-slate-700 mb-1">Invoice Allocations</h4>
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-500">
                          <tr>
                            <th className="p-2">Bill / Invoice</th>
                            <th className="p-2 text-right">Allocated Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedPayment.allocations.map((a: any) => (
                            <tr key={a.id}>
                              <td className="p-2 font-mono">{a.invoiceNumber || a.payable?.billNumber || "Invoice"}</td>
                              <td className="p-2 text-right font-bold text-emerald-600">₹{Number(a.allocatedAmount).toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
