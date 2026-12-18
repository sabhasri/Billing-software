"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import PurchaseModuleTabs from "@/components/PurchaseModuleTabs";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  FileText,
  Search,
  Plus,
  RefreshCw,
  Download,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  DollarSign,
  Building2,
  Warehouse,
  Eye,
  Send,
  X,
  FileCheck,
  Receipt,
  Printer,
  Sparkles
} from "lucide-react";

export default function PurchaseInvoicesPage() {
  return (
    <PermissionGuard permission="purchases.view">
      <PurchaseInvoicesContent />
    </PermissionGuard>
  );
}

function PurchaseInvoicesContent() {
  const [invoices, setInvoices] = useState<any[]>([]);
  const [summary, setSummary] = useState({
    totalInvoices: 0,
    totalAmount: 0,
    outstandingAmount: 0,
    overdueCount: 0,
  });
  const [loading, setLoading] = useState(true);

  // Metadata
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; sku: string; purchasePrice: number }[]>([]);
  const [completedGRNs, setCompletedGRNs] = useState<{ id: string; grnNumber: string; supplierId: string }[]>([]);

  // Filters
  const [search, setSearch] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("All");
  const [warehouseFilter, setWarehouseFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("All");

  // Modals
  const [isNewOpen, setIsNewOpen] = useState(false);
  const [isFromGRNOpen, setIsFromGRNOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<any | null>(null);

  // Form State
  const [form, setForm] = useState({
    supplierInvoiceNumber: "",
    supplierId: "",
    warehouseId: "",
    goodsReceiptId: "",
    paymentTerms: "Net 30",
    freightCharges: 0,
    otherCharges: 0,
    discountAmount: 0,
    notes: "",
    status: "Posted" as "Draft" | "Posted",
    items: [
      { productId: "", quantity: 1, purchasePrice: 0, discountPercent: 0, taxPercent: 18 }
    ],
  });

  const [fromGRNForm, setFromGRNForm] = useState({
    goodsReceiptId: "",
    supplierInvoiceNumber: "",
  });

  const [actionLoading, setActionLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Invoices
  const fetchInvoices = async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({
        search,
        supplierId: supplierFilter,
        warehouseId: warehouseFilter,
        status: statusFilter,
        paymentStatus: paymentStatusFilter,
      });

      const res = await fetch(`/api/purchase-invoices?${query.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setInvoices(json.data || []);
        if (json.summary) setSummary(json.summary);
      }
    } catch (err) {
      console.error("Fetch purchase invoices error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Fetch Metadata
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [supRes, whRes, prodRes, grnRes] = await Promise.all([
          fetch("/api/suppliers"),
          fetch("/api/warehouses"),
          fetch("/api/products"),
          fetch("/api/grn?status=Completed"),
        ]);

        if (supRes.ok) {
          const s = await supRes.json();
          setSuppliers((s.suppliers || s).map((x: any) => ({ id: x.id, name: x.name })));
        }
        if (whRes.ok) {
          const w = await whRes.json();
          setWarehouses(w.map((x: any) => ({ id: x.id, name: x.name })));
        }
        if (prodRes.ok) {
          const p = await prodRes.json();
          setProducts((p.products || p).map((x: any) => ({ id: x.id, name: x.name, sku: x.sku, purchasePrice: Number(x.purchasePrice || 0) })));
        }
        if (grnRes.ok) {
          const g = await grnRes.json();
          setCompletedGRNs((g.data || []).map((x: any) => ({ id: x.id, grnNumber: x.grnNumber, supplierId: x.supplierId })));
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  useEffect(() => {
    fetchInvoices();
  }, [search, supplierFilter, warehouseFilter, statusFilter, paymentStatusFilter]);

  // Live calculation totals
  const calculatedTotals = React.useMemo(() => {
    let subtotal = 0;
    let totalTaxable = 0;
    let totalTax = 0;

    form.items.forEach((item) => {
      const gross = (item.quantity || 0) * (item.purchasePrice || 0);
      const disc = (gross * (item.discountPercent || 0)) / 100;
      const taxable = gross - disc;
      const tax = (taxable * (item.taxPercent || 0)) / 100;

      subtotal += gross;
      totalTaxable += taxable;
      totalTax += tax;
    });

    const beforeRound = totalTaxable + totalTax + (form.freightCharges || 0) + (form.otherCharges || 0) - (form.discountAmount || 0);
    const grandTotal = Math.round(beforeRound);
    const roundOff = Number((grandTotal - beforeRound).toFixed(2));

    return {
      subtotal: Number(subtotal.toFixed(2)),
      taxableAmount: Number(totalTaxable.toFixed(2)),
      taxAmount: Number(totalTax.toFixed(2)),
      cgst: Number((totalTax / 2).toFixed(2)),
      sgst: Number((totalTax / 2).toFixed(2)),
      roundOff,
      grandTotal,
    };
  }, [form]);

  // Auto-load GRN details into Create Invoice Form
  const handleGRNSelectionInForm = async (grnId: string) => {
    setForm((prev) => ({ ...prev, goodsReceiptId: grnId }));
    if (!grnId) return;
    try {
      const res = await fetch(`/api/grn/${grnId}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.data) {
          const grn = json.data;
          const loadedItems = (grn.items || []).map((gi: any) => ({
            goodsReceiptItemId: gi.id,
            productId: gi.productId,
            quantity: gi.receivedQty || gi.acceptedQty || 1,
            purchasePrice: Number(gi.purchasePrice || gi.product?.purchasePrice || 0),
            discountPercent: 0,
            taxPercent: Number(gi.taxPercent || gi.product?.gstRate || 18),
          }));
          setForm((prev) => ({
            ...prev,
            goodsReceiptId: grnId,
            supplierId: grn.supplierId || prev.supplierId,
            warehouseId: grn.warehouseId || prev.warehouseId,
            items: loadedItems.length > 0 ? loadedItems : prev.items,
          }));
        }
      }
    } catch (err) {
      console.error("Error loading GRN details into form:", err);
    }
  };

  // Submit New Invoice
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.supplierInvoiceNumber.trim()) return triggerToast("Supplier Invoice Number is required", "error");
    if (!form.supplierId) return triggerToast("Select a Supplier", "error");
    if (!form.warehouseId) return triggerToast("Select a Warehouse", "error");

    setActionLoading(true);
    try {
      const res = await fetch("/api/purchase-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to create invoice");

      triggerToast(`Purchase Invoice ${json.data.invoiceNumber} created and posted! Accounts Payable updated.`, "success");
      setIsNewOpen(false);
      fetchInvoices();
    } catch (err: any) {
      triggerToast(err.message || "Invoice creation failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Submit From GRN
  const handleFromGRNSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fromGRNForm.goodsReceiptId) return triggerToast("Select a Goods Receipt Note", "error");
    if (!fromGRNForm.supplierInvoiceNumber.trim()) return triggerToast("Supplier Invoice Number is required", "error");

    setActionLoading(true);
    try {
      const res = await fetch("/api/purchase-invoices/from-grn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fromGRNForm),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Conversion failed");

      triggerToast(`Purchase Invoice ${json.data.invoiceNumber} generated from GRN! GL & AP posted.`, "success");
      setIsFromGRNOpen(false);
      fetchInvoices();
    } catch (err: any) {
      triggerToast(err.message || "Failed to generate invoice from GRN", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Post Invoice Action
  const handlePostInvoice = async (id: string) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/purchase-invoices/${id}/post`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Posting failed");

      triggerToast("Purchase invoice posted successfully! Accounts Payable updated.", "success");
      fetchInvoices();
    } catch (err: any) {
      triggerToast(err.message || "Posting failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Cancel Invoice Action
  const handleCancelInvoice = async (id: string) => {
    if (!confirm("Are you sure you want to cancel this Purchase Invoice? This will reverse Accounts Payable and General Ledger entries.")) return;

    setActionLoading(true);
    try {
      const res = await fetch(`/api/purchase-invoices/${id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled via UI" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Cancellation failed");

      triggerToast("Purchase invoice cancelled and GL entries reversed.", "success");
      fetchInvoices();
    } catch (err: any) {
      triggerToast(err.message || "Cancellation failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (invoices.length === 0) return triggerToast("No invoices to export", "info");

    const headers = ["Invoice Number", "Supplier Ref", "Supplier", "Warehouse", "Invoice Date", "Due Date", "Grand Total", "Amount Paid", "Outstanding", "Status", "Payment Status"];
    const rows = invoices.map((i) => [
      i.invoiceNumber,
      `"${i.supplierInvoiceNumber}"`,
      `"${i.supplier?.name}"`,
      `"${i.warehouse?.name}"`,
      new Date(i.invoiceDate).toLocaleDateString(),
      new Date(i.dueDate).toLocaleDateString(),
      i.grandTotal,
      i.amountPaid,
      i.outstandingAmount,
      i.status,
      i.paymentStatus,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Purchase_Invoices_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported to CSV", "success");
  };

  return (
    <SidebarLayout title="Purchase Invoice Module">
      <div className="bm-page">
        <PageHeader title="Purchase Invoices" subtitle="Bills received from suppliers" />
        <PurchaseModuleTabs />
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

        {/* Executive Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Invoices</span>
              <FileText size={16} className="text-blue-500" />
            </div>
            <p className="text-2xl font-black text-slate-900 mt-2">{summary.totalInvoices || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-purple-200 bg-purple-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">Total Amount</span>
              <DollarSign size={16} className="text-purple-500" />
            </div>
            <p className="text-xl font-black text-purple-950 mt-2">
              ₹{Number(summary.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Outstanding Payables</span>
              <AlertTriangle size={16} className="text-amber-500" />
            </div>
            <p className="text-xl font-black text-amber-950 mt-2">
              ₹{Number(summary.outstandingAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-rose-200 bg-rose-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Overdue Invoices</span>
              <Clock size={16} className="text-rose-500" />
            </div>
            <p className="text-2xl font-black text-rose-950 mt-2">{summary.overdueCount || 0}</p>
          </div>
        </div>

        {/* Action Controls & Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search Invoice #, Supplier Ref, or Supplier Name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsFromGRNOpen(true)}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
              >
                <Sparkles size={14} /> Generate from GRN
              </button>

              <button
                onClick={() => setIsNewOpen(true)}
                className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20"
              >
                <Plus size={14} /> New Purchase Invoice
              </button>

              <button
                onClick={handleExportCSV}
                className="px-3 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
              >
                <Download size={14} /> Export CSV
              </button>
            </div>
          </div>

          {/* Secondary Filters */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Supplier</label>
              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:outline-none"
              >
                <option value="All">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Warehouse</label>
              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:outline-none"
              >
                <option value="All">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Posted">Posted</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Payment Status</label>
              <select
                value={paymentStatusFilter}
                onChange={(e) => setPaymentStatusFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-700 focus:outline-none"
              >
                <option value="All">All Payment Statuses</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Paid">Paid</option>
                <option value="Overdue">Overdue</option>
              </select>
            </div>
          </div>
        </div>

        {/* Purchase Invoices Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Invoice #</th>
                  <th className="py-3.5 px-4">Supplier Ref #</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-3">GRN #</th>
                  <th className="py-3.5 px-3">PO #</th>
                  <th className="py-3.5 px-3">Date</th>
                  <th className="py-3.5 px-3">Due Date</th>
                  <th className="py-3.5 px-4 text-right">Grand Total (₹)</th>
                  <th className="py-3.5 px-4 text-right">Outstanding (₹)</th>
                  <th className="py-3.5 px-3 text-center">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Loading Purchase Invoices...
                    </td>
                  </tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-12 text-center text-slate-400">
                      No purchase invoices found matching criteria.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-blue-600">{inv.invoiceNumber}</td>
                      <td className="py-3.5 px-4 font-mono text-slate-900 font-bold">{inv.supplierInvoiceNumber}</td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">{inv.supplier?.name}</td>
                      <td className="py-3.5 px-3 font-mono text-slate-600">
                        {inv.goodsReceipt?.grnNumber ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                            {inv.goodsReceipt.grnNumber}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic text-[10px]">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-mono text-slate-600">
                        {inv.purchaseOrder?.poNumber ? (
                          <span className="px-2 py-0.5 rounded-md bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10px] font-bold">
                            {inv.purchaseOrder.poNumber}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic text-[10px]">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600">
                        {new Date(inv.invoiceDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-3 text-slate-600">
                        {new Date(inv.dueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900">
                        ₹{Number(inv.grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-amber-700">
                        ₹{Number(inv.outstandingAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          inv.status === "Posted" ? "bg-emerald-100 text-emerald-800" :
                          inv.status === "Draft" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"
                        }`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSelectedInvoice(inv)}
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                            title="View Invoice Details"
                          >
                            <Eye size={14} />
                          </button>

                          <button
                            onClick={() => { setSelectedInvoice(inv); setTimeout(() => window.print(), 300); }}
                            className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                            title="Print Invoice"
                          >
                            <Printer size={14} />
                          </button>

                          {inv.status === "Draft" && (
                            <button
                              onClick={() => handlePostInvoice(inv.id)}
                              className="p-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                              title="Post Invoice to AP & GL"
                            >
                              <Send size={14} />
                            </button>
                          )}

                          {inv.status !== "Cancelled" && (
                            <button
                              onClick={() => handleCancelInvoice(inv.id)}
                              className="p-1.5 bg-rose-100 hover:bg-rose-200 text-rose-700 rounded-lg"
                              title="Cancel Invoice"
                            >
                              <XCircle size={14} />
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

        {/* Modal 1: Generate From GRN */}
        {isFromGRNOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <Sparkles size={18} className="text-emerald-600" /> Generate Invoice from GRN
                </h3>
                <button onClick={() => setIsFromGRNOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleFromGRNSubmit} className="space-y-4 text-xs font-semibold">
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Select Completed GRN *</label>
                  <select
                    required
                    value={fromGRNForm.goodsReceiptId}
                    onChange={(e) => setFromGRNForm({ ...fromGRNForm, goodsReceiptId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                  >
                    <option value="">-- Select Completed GRN --</option>
                    {completedGRNs.map((g) => (
                      <option key={g.id} value={g.id}>GRN #{g.grnNumber}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Supplier Invoice Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="INV/2026/089"
                    value={fromGRNForm.supplierInvoiceNumber}
                    onChange={(e) => setFromGRNForm({ ...fromGRNForm, supplierInvoiceNumber: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsFromGRNOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
                  >
                    {actionLoading && <RefreshCw size={14} className="animate-spin" />}
                    Generate & Post Invoice
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal 2: New Manual Purchase Invoice */}
        {isNewOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-4xl p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <FileText size={18} className="text-blue-600" /> Create Purchase Invoice
                </h3>
                <button onClick={() => setIsNewOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs font-semibold">
                
                {/* Optional GRN Link Selection */}
                <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                    Optionally Link Existing Completed Goods Receipt (GRN)
                  </label>
                  <select
                    value={form.goodsReceiptId || ""}
                    onChange={(e) => handleGRNSelectionInForm(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl p-2 font-bold text-slate-900 focus:outline-none"
                  >
                    <option value="">-- Direct Manual Invoice (No GRN Link) --</option>
                    {completedGRNs.map((g) => (
                      <option key={g.id} value={g.id}>
                        GRN #{g.grnNumber}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Supplier *</label>
                    <select
                      required
                      value={form.supplierId}
                      onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="">-- Select Supplier --</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Warehouse *</label>
                    <select
                      required
                      value={form.warehouseId}
                      onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="">-- Select Warehouse --</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Supplier Invoice Ref # *</label>
                    <input
                      type="text"
                      required
                      placeholder="SUPP-INV-9901"
                      value={form.supplierInvoiceNumber}
                      onChange={(e) => setForm({ ...form, supplierInvoiceNumber: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Items Grid */}
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase text-slate-600">Line Items</span>
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, items: [...form.items, { productId: "", quantity: 1, purchasePrice: 0, discountPercent: 0, taxPercent: 18 }] })}
                      className="text-xs text-blue-600 font-bold hover:underline flex items-center gap-1"
                    >
                      <Plus size={12} /> Add Item
                    </button>
                  </div>

                  {form.items.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded-xl border border-slate-200">
                      <div className="col-span-4">
                        <select
                          required
                          value={item.productId}
                          onChange={(e) => {
                            const pId = e.target.value;
                            const found = products.find((x) => x.id === pId);
                            const updated = [...form.items];
                            updated[idx].productId = pId;
                            if (found) updated[idx].purchasePrice = found.purchasePrice;
                            setForm({ ...form, items: updated });
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 text-xs"
                        >
                          <option value="">-- Product --</option>
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                          ))}
                        </select>
                      </div>

                      <div className="col-span-2">
                        <input
                          type="number"
                          min={1}
                          placeholder="Qty"
                          value={item.quantity}
                          onChange={(e) => {
                            const updated = [...form.items];
                            updated[idx].quantity = parseInt(e.target.value, 10) || 1;
                            setForm({ ...form, items: updated });
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-center font-bold text-xs"
                        />
                      </div>

                      <div className="col-span-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="Price"
                          value={item.purchasePrice}
                          onChange={(e) => {
                            const updated = [...form.items];
                            updated[idx].purchasePrice = parseFloat(e.target.value) || 0;
                            setForm({ ...form, items: updated });
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-right font-bold text-xs"
                        />
                      </div>

                      <div className="col-span-2">
                        <input
                          type="number"
                          min={0}
                          placeholder="GST %"
                          value={item.taxPercent}
                          onChange={(e) => {
                            const updated = [...form.items];
                            updated[idx].taxPercent = parseFloat(e.target.value) || 0;
                            setForm({ ...form, items: updated });
                          }}
                          className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-center font-bold text-xs"
                        />
                      </div>

                      <div className="col-span-2 text-right flex items-center justify-between pl-2">
                        <span className="font-bold text-slate-900">
                          ₹{((item.quantity * item.purchasePrice) * (1 + item.taxPercent / 100)).toFixed(2)}
                        </span>
                        {form.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })}
                            className="text-rose-500 hover:text-rose-700"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Totals Summary */}
                <div className="bg-slate-900 text-white rounded-xl p-4 space-y-1 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Taxable Amount</span>
                    <span>₹{calculatedTotals.taxableAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>CGST (9%) + SGST (9%)</span>
                    <span>₹{calculatedTotals.taxAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Round Off</span>
                    <span>₹{calculatedTotals.roundOff.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between font-black text-sm text-emerald-400 pt-1 border-t border-slate-800">
                    <span>Grand Total (AP Liability)</span>
                    <span>₹{calculatedTotals.grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsNewOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    onClick={() => setForm((f) => ({ ...f, status: "Draft" }))}
                    disabled={actionLoading}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-amber-500/20"
                  >
                    {actionLoading && <RefreshCw size={14} className="animate-spin" />}
                    Save as Draft
                  </button>
                  <button
                    type="submit"
                    onClick={() => setForm((f) => ({ ...f, status: "Posted" }))}
                    disabled={actionLoading}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
                  >
                    {actionLoading && <RefreshCw size={14} className="animate-spin" />}
                    Save & Post Invoice
                  </button>
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Modal 3: View Invoice Detail Modal */}
        {selectedInvoice && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-black text-slate-900 text-lg">{selectedInvoice.invoiceNumber}</h3>
                  <p className="text-xs text-slate-400">Supplier Ref: {selectedInvoice.supplierInvoiceNumber}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => window.print()} className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 font-bold text-xs rounded-xl flex items-center gap-1">
                    <Printer size={14} /> Print
                  </button>
                  <button onClick={() => setSelectedInvoice(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs font-semibold bg-slate-50 p-4 rounded-xl">
                <div>
                  <p className="text-slate-400 text-[10px] uppercase font-bold">Supplier Details</p>
                  <p className="font-bold text-slate-900 text-sm mt-0.5">{selectedInvoice.supplier?.name}</p>
                  <p className="text-slate-500">GSTIN: {selectedInvoice.supplier?.gstin || "N/A"}</p>
                </div>

                <div>
                  <p className="text-slate-400 text-[10px] uppercase font-bold">Invoice Info</p>
                  <p className="text-slate-700">Date: {new Date(selectedInvoice.invoiceDate).toLocaleDateString()}</p>
                  <p className="text-slate-700">Due Date: {new Date(selectedInvoice.dueDate).toLocaleDateString()}</p>
                  <p className="text-slate-700">Warehouse: {selectedInvoice.warehouse?.name}</p>
                </div>
              </div>

              {/* Items List */}
              <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-right">Price</th>
                      <th className="p-2.5 text-center">GST %</th>
                      <th className="p-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedInvoice.items?.map((it: any) => (
                      <tr key={it.id}>
                        <td className="p-2.5 font-bold text-slate-900">{it.product?.name}</td>
                        <td className="p-2.5 text-center font-bold">{it.quantity}</td>
                        <td className="p-2.5 text-right">₹{Number(it.purchasePrice).toFixed(2)}</td>
                        <td className="p-2.5 text-center">{Number(it.taxPercent)}%</td>
                        <td className="p-2.5 text-right font-black text-slate-900">₹{Number(it.lineTotal).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-between items-center bg-slate-900 text-white p-4 rounded-xl font-bold text-sm">
                <span>Grand Total</span>
                <span className="text-emerald-400 font-black text-base">₹{Number(selectedInvoice.grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>

            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
