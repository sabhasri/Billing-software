"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  Undo2,
  Search,
  RefreshCw,
  Eye,
  Printer,
  X,
  Trash2,
  Plus,
  Download,
} from "lucide-react";

const RETURN_REASONS = [
  "Customer Return",
  "Defective Product",
  "Wrong Item Delivered",
  "Size / Fit Issue",
  "Changed Mind",
  "Damaged in Transit",
  "Duplicate Order",
];

const REFUND_METHODS = ["Cash", "UPI", "Card", "Bank Transfer", "Customer Credit"];

export default function SalesReturnsPage() {
  return (
    <PermissionGuard permission="customers.view">
      <SalesReturnsContent />
    </PermissionGuard>
  );
}

function SalesReturnsContent() {
  const [returns, setReturns] = useState<any[]>([]);
  const [summary, setSummary] = useState({ totalCount: 0, totalAmount: 0, draftCount: 0, postedCount: 0 });
  const [customers, setCustomers] = useState<{ id: string; name: string }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);

  // List Filters
  const [selectedCustomer, setSelectedCustomer] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [reasonFilter, setReasonFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modals
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<any | null>(null);

  // Invoice search (inside the New Return modal)
  const [invoiceQuery, setInvoiceQuery] = useState("");
  const [invoiceResults, setInvoiceResults] = useState<any[]>([]);
  const [invoiceSearching, setInvoiceSearching] = useState(false);
  const [selectedSale, setSelectedSale] = useState<any | null>(null);
  const [saleLoading, setSaleLoading] = useState(false);
  const [availableSaleItems, setAvailableSaleItems] = useState<any[]>([]);

  // Form State
  const [form, setForm] = useState({
    warehouseId: "",
    returnReason: "Customer Return",
    refundMethod: "Cash",
    remarks: "",
    status: "Posted" as "Draft" | "Posted",
    items: [] as { saleItemId: string; productId: string; productName: string; sku: string; quantity: number; unitPrice: number; maxReturnable: number; reason: string; condition: string }[],
  });
  const [formLoading, setFormLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Load metadata (customers + warehouses for filters/form)
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [custRes, whRes] = await Promise.all([
          fetch("/api/customers"),
          fetch("/api/warehouses"),
        ]);
        if (custRes.ok) {
          const json = await custRes.json();
          const list = json.customers || json.data || json;
          setCustomers(Array.isArray(list) ? list.map((c: any) => ({ id: c.id, name: c.name })) : []);
        }
        if (whRes.ok) {
          const json = await whRes.json();
          const list = json.warehouses || json.data || json;
          setWarehouses(Array.isArray(list) ? list.map((w: any) => ({ id: w.id, name: w.name })) : []);
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  // Fetch Returns List
  const fetchReturns = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams();
      if (selectedCustomer !== "All") query.append("customerId", selectedCustomer);
      if (statusFilter !== "All") query.append("status", statusFilter);
      if (reasonFilter !== "All") query.append("returnReason", reasonFilter);
      if (startDate) query.append("startDate", startDate);
      if (endDate) query.append("endDate", endDate);

      const res = await fetch(`/api/sales-returns?${query.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setReturns(json.data || []);
        if (json.summary) setSummary(json.summary);
      }
    } catch (err) {
      console.error("Fetch sales returns error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCustomer, statusFilter, reasonFilter, startDate, endDate]);

  // Search invoices to return against
  const handleInvoiceSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!invoiceQuery.trim()) return;
    setInvoiceSearching(true);
    try {
      const res = await fetch(`/api/sales?search=${encodeURIComponent(invoiceQuery.trim())}&limit=15`);
      if (res.ok) {
        const json = await res.json();
        setInvoiceResults(Array.isArray(json) ? json : []);
      }
    } catch (err) {
      console.error("Invoice search error:", err);
    } finally {
      setInvoiceSearching(false);
    }
  };

  // Select an invoice — load its returnable items
  const handleSelectSale = async (saleId: string) => {
    setSaleLoading(true);
    setInvoiceResults([]);
    try {
      const res = await fetch(`/api/sales/${saleId}/returnable`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        triggerToast(json?.error || "Unable to load this invoice's items.", "error");
        return;
      }

      setSelectedSale(json.sale);
      setAvailableSaleItems(json.items || []);

      const returnable = (json.items || []).filter((i: any) => i.maxReturnableQuantity > 0);

      setForm((prev) => ({
        ...prev,
        items: returnable.map((i: any) => ({
          saleItemId: i.saleItemId,
          productId: i.productId,
          productName: i.productName,
          sku: i.sku,
          quantity: Math.min(1, i.maxReturnableQuantity),
          unitPrice: i.sellingPrice,
          maxReturnable: i.maxReturnableQuantity,
          reason: prev.returnReason,
          condition: "Good",
        })),
      }));

      if ((json.items || []).length === 0) {
        triggerToast("This invoice has no items.", "info");
      } else if (returnable.length === 0) {
        triggerToast("Every item on this invoice has already been fully returned.", "info");
      }
    } catch (err) {
      console.error("Select sale error:", err);
      triggerToast("Unable to load this invoice's items.", "error");
    } finally {
      setSaleLoading(false);
    }
  };

  const handleClearSale = () => {
    setSelectedSale(null);
    setAvailableSaleItems([]);
    setForm((prev) => ({ ...prev, items: [] }));
  };

  // Item edits
  const handleItemChange = (index: number, field: string, value: any) => {
    setForm((prev) => {
      const updated = [...prev.items];
      const target = { ...updated[index] };

      if (field === "quantity") {
        const numVal = parseFloat(value) || 0;
        if (numVal > target.maxReturnable) {
          triggerToast(`Quantity cannot exceed remaining returnable quantity (${target.maxReturnable})`, "error");
        }
        target.quantity = numVal;
      } else {
        (target as any)[field] = value;
      }

      updated[index] = target;
      return { ...prev, items: updated };
    });
  };

  const handleRemoveItem = (index: number) => {
    setForm((prev) => ({ ...prev, items: prev.items.filter((_, i) => i !== index) }));
  };

  const calculateFormTotal = () => {
    return form.items.reduce((sum, item) => sum + (item.quantity || 0) * (item.unitPrice || 0), 0);
  };

  const resetForm = () => {
    setForm({ warehouseId: "", returnReason: "Customer Return", refundMethod: "Cash", remarks: "", status: "Posted", items: [] });
    setSelectedSale(null);
    setAvailableSaleItems([]);
    setInvoiceQuery("");
    setInvoiceResults([]);
  };

  // Submit New Sales Return
  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSale) return triggerToast("Search for and select an invoice to return against.", "error");
    if (form.items.length === 0) return triggerToast("Add at least one return item", "error");

    for (const item of form.items) {
      if (item.quantity <= 0) return triggerToast("Return quantity must be greater than zero", "error");
      if (item.quantity > item.maxReturnable) {
        return triggerToast(`Return quantity for ${item.productName} (${item.quantity}) exceeds remaining returnable quantity (${item.maxReturnable})`, "error");
      }
    }

    setFormLoading(true);
    try {
      const res = await fetch("/api/sales-returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          saleId: selectedSale.id,
          warehouseId: form.warehouseId || undefined,
          returnReason: form.returnReason,
          refundMethod: form.refundMethod,
          remarks: form.remarks,
          status: form.status,
          items: form.items.map((i) => ({
            saleItemId: i.saleItemId,
            productId: i.productId,
            quantity: i.quantity,
            reason: i.reason,
            condition: i.condition,
          })),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Sales return creation failed");

      triggerToast(`Sales Return ${json.data.returnNumber} created${form.status === "Posted" ? " & posted successfully! Stock restored." : " as draft."}`, "success");
      setIsNewModalOpen(false);
      resetForm();
      fetchReturns();
    } catch (err: any) {
      triggerToast(err.message || "Sales return creation failed", "error");
    } finally {
      setFormLoading(false);
    }
  };

  // Cancel Sales Return
  const handleCancelReturn = async (returnId: string) => {
    if (!confirm("Are you sure you want to cancel this sales return? Stock and customer balance effects will be reversed.")) return;
    try {
      const res = await fetch(`/api/sales-returns/${returnId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Cancellation failed");
      triggerToast("Sales return cancelled. Stock and customer balance reversed successfully.", "success");
      fetchReturns();
    } catch (err: any) {
      triggerToast(err.message || "Cancellation failed", "error");
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (returns.length === 0) return triggerToast("No returns to export", "info");
    const headers = ["Return #", "Date", "Customer", "Invoice #", "Reason", "Refund Method", "Grand Total", "Status"];
    const rows = returns.map((r) => [
      r.returnNumber,
      new Date(r.returnDate).toLocaleDateString(),
      r.customer?.name || "Walk-in",
      r.sale?.invoiceNumber || "",
      r.returnReason,
      r.refundMethod,
      r.grandTotal,
      r.status,
    ]);
    const csv = [headers, ...rows].map((row) => row.map((c) => `"${c ?? ""}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Sales_Returns_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    triggerToast("Exported to CSV", "success");
  };

  const formTotal = calculateFormTotal();

  return (
    <SidebarLayout title="Sales Returns">
      <div className="bm-page">
        <PageHeader title="Sales Returns" subtitle="Record customer returns against a sale invoice — restocks inventory and reverses the customer balance automatically.">
          <button
              onClick={handleExportCSV}
              className="h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 bg-white"
            >
              <Download size={12} className="text-slate-400" /> Export CSV
            </button><button
              onClick={() => { resetForm(); setIsNewModalOpen(true); }}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
            >
              <Plus size={12} /> New Return
            </button>
        </PageHeader>
        <div className="bm-page-body">

        {/* Toast */}
        {toast && (
          <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toast.type === "error" ? "bg-rose-950 text-rose-100 border-rose-800" :
            toast.type === "info" ? "bg-blue-950 text-blue-100 border-blue-800" : "bg-emerald-950 text-emerald-100 border-emerald-800"
          }`}>
            <span>{toast.message}</span>
          </div>
        )}


        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span className="text-rose-600">
            <b className="text-[13px]">₹{Number(summary.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</b> total return value
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{summary.postedCount || 0}</b> posted returns</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-amber-700"><b className="text-[13px]">{summary.draftCount || 0}</b> draft returns</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{summary.totalCount || 0}</b> total records</span>
        </div>

        {/* Filter controls */}
        <div className="flex flex-wrap gap-2 items-center">
          <select
            value={selectedCustomer}
            onChange={(e) => setSelectedCustomer(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>

          <select
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Reasons</option>
            {RETURN_REASONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Statuses</option>
            <option value="Posted">Posted</option>
            <option value="Draft">Draft</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />

          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {returns.length} record{returns.length === 1 ? "" : "s"}
          </span>
        </div>

        {/* Returns Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Return #</th>
                  <th className="py-2.5 text-left">Date</th>
                  <th className="py-2.5 text-left">Customer</th>
                  <th className="py-2.5 text-left">Invoice #</th>
                  <th className="py-2.5 text-left">Reason</th>
                  <th className="py-2.5 text-center">Items</th>
                  <th className="py-2.5 text-right">Grand Total</th>
                  <th className="py-2.5 text-center">Status</th>
                  <th className="py-2.5 text-center px-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400 font-medium">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-violet-500" />
                      Loading Sales Returns...
                    </td>
                  </tr>
                ) : returns.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400 font-medium">
                      No sales returns found. Click &quot;New Return&quot; to record one.
                    </td>
                  </tr>
                ) : (
                  returns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2 px-3">
                        <span className="font-mono font-bold text-slate-900 bg-slate-50 px-2 py-0.5 rounded-md">{r.returnNumber}</span>
                      </td>
                      <td className="py-2 text-slate-500 font-medium">
                        {new Date(r.returnDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-2 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                            {(r.customer?.name || "W").charAt(0)}
                          </div>
                          <span>{r.customer?.name || "Walk-in Customer"}</span>
                        </div>
                      </td>
                      <td className="py-2 font-mono text-slate-500">{r.sale?.invoiceNumber || "—"}</td>
                      <td className="py-2">
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black border bg-amber-50 border-amber-200 text-amber-700">
                          {r.returnReason}
                        </span>
                      </td>
                      <td className="py-2 text-center font-bold">{r.items?.length || 0}</td>
                      <td className="py-2 text-right font-extrabold text-slate-900">
                        ₹{Number(r.grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${
                          r.status === "Posted" || r.status === "Approved" ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
                          r.status === "Cancelled" ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-amber-50 border-amber-200 text-amber-700"
                        }`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 text-center px-3">
                        <div className="flex items-center justify-center gap-2">
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => { setSelectedReturn(r); setIsDetailModalOpen(true); }}
                              title="View Details"
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                            >
                              <Eye size={12} />
                            </button>
                          </div>
                          {(r.status === "Posted" || r.status === "Approved") && (
                            <button
                              onClick={() => handleCancelReturn(r.id)}
                              className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-bold text-[9px] transition-all"
                            >
                              Cancel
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

        {/* Modal: New Sales Return */}
        {isNewModalOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-3xl p-6 space-y-4 font-sans max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <Undo2 size={18} className="text-rose-600" /> Record Sales Return
                </h3>
                <button onClick={() => { setIsNewModalOpen(false); resetForm(); }} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitReturn} className="space-y-4 text-xs font-semibold">

                {/* Step 1: Find invoice */}
                {!selectedSale ? (
                  <div className="space-y-2">
                    <label className="block text-[10px] font-black uppercase text-slate-500">Search Invoice # or Customer Name *</label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={invoiceQuery}
                          onChange={(e) => setInvoiceQuery(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleInvoiceSearch(); } }}
                          placeholder="e.g. INV-2026-0001 or customer name"
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 font-bold text-slate-900 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleInvoiceSearch()}
                        disabled={invoiceSearching}
                        className="px-4 py-2.5 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5"
                      >
                        {invoiceSearching ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                        Search
                      </button>
                    </div>

                    {invoiceResults.length > 0 && (
                      <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto divide-y divide-slate-100">
                        {invoiceResults.map((s) => (
                          <button
                            type="button"
                            key={s.id}
                            onClick={() => handleSelectSale(s.id)}
                            className="w-full text-left px-3 py-2.5 hover:bg-slate-50 flex items-center justify-between"
                          >
                            <div>
                              <p className="font-mono font-bold text-slate-900">{s.invoiceNumber}</p>
                              <p className="text-[10px] text-slate-400">{s.customer?.name} &middot; {new Date(s.date).toLocaleDateString()}</p>
                            </div>
                            <p className="font-black text-slate-700">₹{Number(s.total).toFixed(2)}</p>
                          </button>
                        ))}
                      </div>
                    )}

                    {saleLoading && (
                      <p className="text-slate-400 text-xs italic text-center py-3">
                        <RefreshCw size={14} className="animate-spin inline mr-1.5" /> Loading invoice items...
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex items-center justify-between">
                    <div>
                      <p className="font-mono font-black text-slate-900">{selectedSale.invoiceNumber}</p>
                      <p className="text-[10px] text-slate-500">Total: ₹{Number(selectedSale.total).toFixed(2)} &middot; {selectedSale.paymentMode}</p>
                    </div>
                    <button type="button" onClick={handleClearSale} className="text-xs font-bold text-rose-600 hover:text-rose-700">
                      Change Invoice
                    </button>
                  </div>
                )}

                {selectedSale && (
                  <>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Return Reason *</label>
                        <select
                          value={form.returnReason}
                          onChange={(e) => setForm({ ...form, returnReason: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                        >
                          {RETURN_REASONS.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Refund Method *</label>
                        <select
                          value={form.refundMethod}
                          onChange={(e) => setForm({ ...form, refundMethod: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                        >
                          {REFUND_METHODS.map((m) => (
                            <option key={m} value={m}>{m}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Restock Warehouse</label>
                        <select
                          value={form.warehouseId}
                          onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                        >
                          <option value="">-- Default Warehouse --</option>
                          {warehouses.map((w) => (
                            <option key={w.id} value={w.id}>{w.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Items Grid */}
                    <div className="space-y-2 border-t border-slate-100 pt-3">
                      <h4 className="text-xs font-black uppercase text-slate-500">Return Items</h4>

                      {form.items.length === 0 ? (
                        <p className="text-slate-400 text-xs italic text-center py-4 border border-dashed border-slate-200 rounded-xl">
                          No returnable items on this invoice.
                        </p>
                      ) : (
                        <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                                <th className="p-2">Product</th>
                                <th className="p-2 w-28 text-center">Return Qty</th>
                                <th className="p-2 w-24 text-right">Price (₹)</th>
                                <th className="p-2 w-28 text-center">Condition</th>
                                <th className="p-2 w-10"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {form.items.map((item, idx) => (
                                <tr key={item.saleItemId} className="hover:bg-slate-50">
                                  <td className="p-2">
                                    <p className="font-bold text-slate-900">{item.productName}</p>
                                    <p className="text-[10px] text-slate-400 font-mono">{item.sku}</p>
                                  </td>
                                  <td className="p-2 text-center">
                                    <div className="flex flex-col items-center">
                                      <input
                                        type="number"
                                        min="1"
                                        max={item.maxReturnable}
                                        value={item.quantity}
                                        onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                                        className="w-full bg-white border border-slate-200 rounded-lg p-1 text-center font-bold focus:outline-none"
                                      />
                                      <span className="text-[9px] font-bold text-slate-400 mt-0.5">
                                        Max: {item.maxReturnable}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="p-2 text-right font-bold text-slate-700">
                                    {Number(item.unitPrice).toFixed(2)}
                                  </td>
                                  <td className="p-2 text-center">
                                    <select
                                      value={item.condition}
                                      onChange={(e) => handleItemChange(idx, "condition", e.target.value)}
                                      className="w-full bg-white border border-slate-200 rounded-lg p-1 font-bold text-slate-900 focus:outline-none"
                                    >
                                      <option value="Good">Good</option>
                                      <option value="Damaged">Damaged</option>
                                      <option value="Defective">Defective</option>
                                    </select>
                                  </td>
                                  <td className="p-2 text-center">
                                    <button type="button" onClick={() => handleRemoveItem(idx)} className="text-rose-500 hover:text-rose-700">
                                      <Trash2 size={14} />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Remarks (optional)</label>
                      <input
                        type="text"
                        value={form.remarks}
                        onChange={(e) => setForm({ ...form, remarks: e.target.value })}
                        placeholder="Internal notes about this return..."
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-semibold text-slate-800 focus:outline-none"
                      />
                    </div>

                    {/* Calculation Summary */}
                    <div className="bg-slate-900 text-white p-3 rounded-2xl flex justify-between items-center text-xs">
                      <span className="text-slate-400">Tax & final totals are recalculated precisely on the server from the original invoice's rates.</span>
                      <div>
                        <span className="text-slate-400 font-bold uppercase text-[10px] mr-2">Approx. Return Value:</span>
                        <span className="text-base font-black text-rose-400">₹{formTotal.toFixed(2)}</span>
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => { setIsNewModalOpen(false); resetForm(); }}
                        className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={formLoading || form.items.length === 0}
                        className="px-5 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
                      >
                        {formLoading && <RefreshCw size={14} className="animate-spin" />}
                        Confirm & Post Return
                      </button>
                    </div>
                  </>
                )}

              </form>
            </div>
          </div>
        )}

        {/* Modal: View Return Details */}
        {isDetailModalOpen && selectedReturn && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-xl p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">

              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-black text-slate-900 text-base">{selectedReturn.returnNumber}</h3>
                  <p className="text-xs text-slate-500 font-mono">
                    {selectedReturn.customer?.name || "Walk-in Customer"} &middot; Invoice {selectedReturn.sale?.invoiceNumber} &middot; {selectedReturn.returnReason}
                  </p>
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
                <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl">
                  <div>
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Grand Total</span>
                    <p className="text-base font-black text-rose-700">₹{Number(selectedReturn.grandTotal).toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Refund Method</span>
                    <p className="text-sm font-bold text-slate-800">{selectedReturn.refundMethod}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Status</span>
                    <p className="text-sm font-bold text-emerald-700">{selectedReturn.status}</p>
                  </div>
                </div>

                {selectedReturn.items?.length > 0 && (
                  <div>
                    <h4 className="font-bold text-slate-700 mb-1">Returned Items</h4>
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-[10px] font-bold uppercase text-slate-500">
                          <tr>
                            <th className="p-2">Product</th>
                            <th className="p-2 text-center">Qty</th>
                            <th className="p-2 text-right">Price</th>
                            <th className="p-2 text-right">Line Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-semibold">
                          {selectedReturn.items.map((i: any) => (
                            <tr key={i.id}>
                              <td className="p-2 font-bold text-slate-900">{i.product?.name}</td>
                              <td className="p-2 text-center">{Number(i.quantity)}</td>
                              <td className="p-2 text-right">₹{Number(i.unitPrice).toFixed(2)}</td>
                              <td className="p-2 text-right font-bold text-slate-900">₹{Number(i.total).toFixed(2)}</td>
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
