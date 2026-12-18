"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import PurchaseModuleTabs from "@/components/PurchaseModuleTabs";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  Undo2,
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
  AlertTriangle,
  Layers,
  Trash2,
  ArrowRightLeft
} from "lucide-react";

export default function PurchaseReturnsPage() {
  return (
    <PermissionGuard permission="purchases.view">
      <PurchaseReturnsContent />
    </PermissionGuard>
  );
}

function PurchaseReturnsContent() {
  const [returns, setReturns] = useState<any[]>([]);
  const [summary, setSummary] = useState({ totalCount: 0, totalAmount: 0, draftCount: 0, postedCount: 0, damagedCount: 0 });
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [purchaseInvoices, setPurchaseInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [selectedSupplier, setSelectedSupplier] = useState("All");
  const [selectedWarehouse, setSelectedWarehouse] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [reasonFilter, setReasonFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modals
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedReturn, setSelectedReturn] = useState<any | null>(null);

  // Form State
  const [form, setForm] = useState({
    supplierId: "",
    warehouseId: "",
    purchaseInvoiceId: "",
    returnDate: new Date().toISOString().split("T")[0],
    returnReason: "Damaged Goods",
    remarks: "",
    status: "Posted" as "Draft" | "Pending Approval" | "Approved" | "Posted",
    items: [] as { productId: string; quantityReturned: number; unitPrice: number; discountPercent: number; taxPercent: number; returnReason: string; condition: string }[],
  });

  const [formLoading, setFormLoading] = useState(false);
  const [availableInvoiceProducts, setAvailableInvoiceProducts] = useState<any[]>([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);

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
        const [supRes, whRes, prodRes, invRes] = await Promise.all([
          fetch("/api/suppliers"),
          fetch("/api/warehouses"),
          fetch("/api/products"),
          fetch("/api/purchase-invoices"),
        ]);

        if (supRes.ok) {
          const json = await supRes.json();
          const list = json.suppliers || json;
          setSuppliers(list.map((s: any) => ({ id: s.id, name: s.name })));
        }

        if (whRes.ok) {
          const json = await whRes.json();
          const list = json.warehouses || json.data || json;
          setWarehouses(list.map((w: any) => ({ id: w.id, name: w.name })));
        }

        if (prodRes.ok) {
          const json = await prodRes.json();
          setProducts(json.products || json.data || []);
        }

        if (invRes.ok) {
          const json = await invRes.json();
          setPurchaseInvoices(json.data || []);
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
      if (selectedSupplier !== "All") query.append("supplierId", selectedSupplier);
      if (selectedWarehouse !== "All") query.append("warehouseId", selectedWarehouse);
      if (statusFilter !== "All") query.append("status", statusFilter);
      if (reasonFilter !== "All") query.append("returnReason", reasonFilter);
      if (startDate) query.append("startDate", startDate);
      if (endDate) query.append("endDate", endDate);

      const res = await fetch(`/api/purchase-returns?${query.toString()}`);
      if (res.ok) {
        const json = await res.json();
        setReturns(json.data || []);
        if (json.summary) setSummary(json.summary);
      }
    } catch (err) {
      console.error("Fetch returns error:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, [selectedSupplier, selectedWarehouse, statusFilter, reasonFilter, startDate, endDate]);

  // Handle Invoice Selection in Form to prefill items
  const handleInvoiceSelectInForm = async (invoiceId: string) => {
    setForm((prev) => ({ ...prev, purchaseInvoiceId: invoiceId, items: [] }));
    setAvailableInvoiceProducts([]);

    if (!invoiceId) return;

    setInvoiceLoading(true);
    try {
      const res = await fetch(`/api/purchase-invoices/${invoiceId}/items`);
      const json = await res.json();

      if (!res.ok || !json.success || !json.data) {
        console.error("Invoice items fetch failed:", json?.error);
        triggerToast(json?.error || "Unable to load products from this purchase invoice.", "error");
        return;
      }

      const invData = json.data;
      const loadedItems = invData.items || [];
      setAvailableInvoiceProducts(loadedItems);

      const validItems = loadedItems.filter((item: any) => item.returnableQuantity > 0);

      setForm((prev) => ({
        ...prev,
        supplierId: invData.supplierId || prev.supplierId,
        warehouseId: invData.warehouseId || prev.warehouseId,
        items: validItems.map((item: any) => ({
          productId: item.productId,
          batchId: item.batchId || undefined,
          quantityReturned: Math.min(1, item.returnableQuantity),
          unitPrice: item.unitPrice,
          discountPercent: item.discountPercent || 0,
          taxPercent: item.taxRate || 0,
          maxReturnable: item.returnableQuantity,
          returnReason: prev.returnReason,
          condition: "Damaged",
        })),
      }));

      if (loadedItems.length === 0) {
        triggerToast("Unable to load products from this purchase invoice.", "error");
      } else if (validItems.length === 0) {
        triggerToast("All line items in this invoice have already been returned.", "info");
      }
    } catch (err: any) {
      console.error("Fetch invoice line items error:", err);
      triggerToast("Unable to load products from this purchase invoice.", "error");
    } finally {
      setInvoiceLoading(false);
    }
  };

  // Add Item to Form
  const handleAddItem = () => {
    if (availableInvoiceProducts.length === 0) {
      return triggerToast("Please select a Purchase Invoice to load available products.", "info");
    }

    const unusedProd =
      availableInvoiceProducts.find((p) => !form.items.some((i) => i.productId === p.productId)) ||
      availableInvoiceProducts[0];

    if (!unusedProd) return;

    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          productId: unusedProd.productId,
          batchId: unusedProd.batchId || undefined,
          quantityReturned: Math.min(1, unusedProd.returnableQuantity),
          unitPrice: unusedProd.unitPrice,
          discountPercent: unusedProd.discountPercent || 0,
          taxPercent: unusedProd.taxRate || 0,
          maxReturnable: unusedProd.returnableQuantity,
          returnReason: prev.returnReason,
          condition: "Damaged",
        },
      ],
    }));
  };

  // Remove Item from Form
  const handleRemoveItem = (index: number) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index),
    }));
  };

  // Update Item in Form
  const handleItemChange = (index: number, field: string, value: any) => {
    setForm((prev) => {
      const updated = [...prev.items];
      const targetItem = { ...updated[index] };

      if (field === "productId") {
        const invProd = availableInvoiceProducts.find((p) => p.productId === value);
        if (invProd) {
          targetItem.productId = value;
          targetItem.unitPrice = invProd.unitPrice;
          targetItem.taxPercent = invProd.taxRate;
          targetItem.discountPercent = invProd.discountPercent || 0;
          (targetItem as any).maxReturnable = invProd.returnableQuantity;
          targetItem.quantityReturned = Math.min(1, invProd.returnableQuantity);
        }
      } else if (field === "quantityReturned") {
        const numVal = parseFloat(value) || 0;
        const maxRet = (targetItem as any).maxReturnable;
        if (maxRet !== undefined && numVal > maxRet) {
          triggerToast(`Quantity cannot exceed remaining returnable quantity (${maxRet})`, "error");
        }
        (targetItem as any)[field] = numVal;
      } else {
        (targetItem as any)[field] = value;
      }

      updated[index] = targetItem;
      return { ...prev, items: updated };
    });
  };

  // Calculate Form Totals
  const calculateFormTotals = () => {
    let subtotal = 0;
    let totalTax = 0;

    form.items.forEach((item) => {
      const qty = item.quantityReturned || 0;
      const price = item.unitPrice || 0;
      const disc = item.discountPercent || 0;
      const tax = item.taxPercent || 0;

      const gross = qty * price;
      const discAmt = (gross * disc) / 100;
      const taxable = gross - discAmt;
      const taxAmt = (taxable * tax) / 100;

      subtotal += taxable;
      totalTax += taxAmt;
    });

    return {
      subtotal: subtotal.toFixed(2),
      totalTax: totalTax.toFixed(2),
      grandTotal: (subtotal + totalTax).toFixed(2),
    };
  };

  // Submit New Purchase Return
  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.supplierId || !form.warehouseId) {
      return triggerToast("Select supplier and warehouse", "error");
    }
    if (form.items.length === 0) {
      return triggerToast("Add at least one return item", "error");
    }

    for (const item of form.items) {
      if (!item.productId) return triggerToast("Select a valid product for all return items", "error");
      if (item.quantityReturned <= 0) return triggerToast("Return quantity must be greater than zero", "error");
      const maxRet = (item as any).maxReturnable;
      if (maxRet !== undefined && item.quantityReturned > maxRet) {
        const prod = availableInvoiceProducts.find((p) => p.productId === item.productId);
        return triggerToast(`Return quantity for ${prod?.productName || 'item'} (${item.quantityReturned}) exceeds remaining returnable quantity (${maxRet})`, "error");
      }
    }

    setFormLoading(true);
    try {
      const res = await fetch("/api/purchase-returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Purchase return creation failed");

      triggerToast(`Purchase Return ${json.data.returnNumber} created & posted successfully! Inventory updated.`, "success");
      setIsNewModalOpen(false);
      fetchReturns();
    } catch (err: any) {
      triggerToast(err.message || "Purchase return creation failed", "error");
    } finally {
      setFormLoading(false);
    }
  };

  // Cancel Purchase Return
  const handleCancelReturn = async (returnId: string) => {
    if (!confirm("Are you sure you want to cancel & reverse this purchase return? Stock and GL entries will be restored.")) return;

    try {
      const res = await fetch(`/api/purchase-returns/${returnId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "User requested return cancellation" }),
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Cancellation failed");

      triggerToast("Purchase return cancelled. Stock restored and GL entries reversed successfully.", "success");
      fetchReturns();
    } catch (err: any) {
      triggerToast(err.message || "Cancellation failed", "error");
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (returns.length === 0) return triggerToast("No returns to export", "info");
    const headers = ["Return #", "Date", "Supplier", "Warehouse", "Reason", "Subtotal (₹)", "Tax (₹)", "Grand Total (₹)", "Status"];
    const rows = returns.map((r) => [
      `"${r.returnNumber}"`,
      new Date(r.returnDate).toLocaleDateString(),
      `"${r.supplier?.name}"`,
      `"${r.warehouse?.name}"`,
      `"${r.returnReason}"`,
      r.subtotal,
      r.taxableAmount,
      r.grandTotal,
      r.status,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Purchase_Returns_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported to CSV", "success");
  };

  const formTotals = calculateFormTotals();

  return (
    <SidebarLayout title="Enterprise Purchase Return Module">
      <div className="bm-page">
        <PageHeader title="Purchase Returns" subtitle="Goods sent back to suppliers" />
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

        {/* Dashboard Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-rose-200 bg-rose-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Total Return Value</span>
              <Undo2 size={16} className="text-rose-500" />
            </div>
            <p className="text-2xl font-black text-rose-950 mt-2">
              ₹{Number(summary.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Posted Returns</span>
              <CheckCircle2 size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-emerald-950 mt-2">{summary.postedCount || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Damaged Stock Returns</span>
              <AlertTriangle size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-amber-950 mt-2">{summary.damagedCount || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Quick Action</span>
              <p className="text-xs text-slate-500 mt-1 font-semibold">Initiate Stock Return</p>
            </div>
            <button
              onClick={() => setIsNewModalOpen(true)}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
            >
              <Plus size={16} /> New Return
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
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
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Warehouse</label>
              <select
                value={selectedWarehouse}
                onChange={(e) => setSelectedWarehouse(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
              >
                <option value="All">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Return Reason</label>
              <select
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
              >
                <option value="All">All Reasons</option>
                <option value="Damaged Goods">Damaged Goods</option>
                <option value="Wrong Item">Wrong Item</option>
                <option value="Expired Stock">Expired Stock</option>
                <option value="Quality Issue">Quality Issue</option>
                <option value="Excess Supply">Excess Supply</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">Status</label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Posted">Posted</option>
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

        {/* Returns Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Return #</th>
                  <th className="py-3.5 px-4">Date</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4">Warehouse</th>
                  <th className="py-3.5 px-4">Reason</th>
                  <th className="py-3.5 px-4 text-center">Items Count</th>
                  <th className="py-3.5 px-4 text-right">Grand Total (₹)</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-rose-600" />
                      Loading Purchase Returns...
                    </td>
                  </tr>
                ) : returns.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      No purchase returns found. Click "New Return" to record a return.
                    </td>
                  </tr>
                ) : (
                  returns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-rose-600">{r.returnNumber}</td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {new Date(r.returnDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">{r.supplier?.name}</td>
                      <td className="py-3.5 px-4 text-slate-700">{r.warehouse?.name}</td>
                      <td className="py-3.5 px-4">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                          {r.returnReason}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center font-bold">{r.items?.length || 0}</td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900">
                        ₹{Number(r.grandTotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          r.status === "Posted" ? "bg-emerald-100 text-emerald-800" :
                          r.status === "Cancelled" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                        }`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => { setSelectedReturn(r); setIsDetailModalOpen(true); }}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                            title="View Details"
                          >
                            <Eye size={16} />
                          </button>
                          {r.status === "Posted" && (
                            <button
                              onClick={() => handleCancelReturn(r.id)}
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                              title="Cancel & Reverse Stock/GL"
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

        {/* Modal: New Purchase Return */}
        {isNewModalOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-3xl p-6 space-y-4 font-sans max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <Undo2 size={18} className="text-rose-600" /> Record Purchase Return
                </h3>
                <button onClick={() => setIsNewModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitReturn} className="space-y-4 text-xs font-semibold">
                
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Select Supplier *</label>
                    <select
                      required
                      value={form.supplierId}
                      onChange={(e) => {
                        const newSupId = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          supplierId: newSupId,
                          purchaseInvoiceId: "",
                          items: [],
                        }));
                        setAvailableInvoiceProducts([]);
                      }}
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
                    <label className="block text-[10px] font-black uppercase text-slate-400 mb-1">
                      Pull From Purchase Invoice {invoiceLoading && "(Loading...)"}
                    </label>
                    <select
                      value={form.purchaseInvoiceId}
                      onChange={(e) => handleInvoiceSelectInForm(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="">-- Select Purchase Invoice --</option>
                      {(form.supplierId ? purchaseInvoices.filter((i) => i.supplierId === form.supplierId) : purchaseInvoices).map((i) => (
                        <option key={i.id} value={i.id}>{i.invoiceNumber} (₹{i.grandTotal})</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Return Reason *</label>
                    <select
                      value={form.returnReason}
                      onChange={(e) => setForm({ ...form, returnReason: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="Damaged Goods">Damaged Goods</option>
                      <option value="Wrong Item">Wrong Item</option>
                      <option value="Expired Stock">Expired Stock</option>
                      <option value="Quality Issue">Quality Issue</option>
                      <option value="Excess Supply">Excess Supply</option>
                      <option value="Supplier Error">Supplier Error</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Return Date *</label>
                    <input
                      type="date"
                      required
                      value={form.returnDate}
                      onChange={(e) => setForm({ ...form, returnDate: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Items Grid */}
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase text-slate-500">Return Items Grid</h4>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs flex items-center gap-1"
                    >
                      <Plus size={14} /> Add Line Item
                    </button>
                  </div>

                  {form.items.length === 0 ? (
                    <p className="text-slate-400 text-xs italic text-center py-4 border border-dashed border-slate-200 rounded-xl">
                      No items added to return. Select a Purchase Invoice above to load invoice line items.
                    </p>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                            <th className="p-2">Product</th>
                            <th className="p-2 w-28 text-center">Return Qty</th>
                            <th className="p-2 w-28 text-right">Unit Price (₹)</th>
                            <th className="p-2 w-20 text-right">Tax %</th>
                            <th className="p-2 w-28 text-center">Condition</th>
                            <th className="p-2 w-10"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {form.items.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-2">
                                <select
                                  value={item.productId}
                                  onChange={(e) => handleItemChange(idx, "productId", e.target.value)}
                                  className="w-full bg-white border border-slate-200 rounded-lg p-1 font-bold text-slate-900 focus:outline-none"
                                >
                                  {availableInvoiceProducts.length === 0 ? (
                                    <option value="">-- Select Purchase Invoice First --</option>
                                  ) : (
                                    availableInvoiceProducts.map((p) => (
                                      <option key={p.productId} value={p.productId}>
                                        {p.productName} ({p.sku})
                                      </option>
                                    ))
                                  )}
                                </select>
                              </td>
                              <td className="p-2 text-center">
                                <div className="flex flex-col items-center">
                                  <input
                                    type="number"
                                    min="1"
                                    max={(item as any).maxReturnable ?? undefined}
                                    value={item.quantityReturned}
                                    onChange={(e) => handleItemChange(idx, "quantityReturned", parseFloat(e.target.value) || 0)}
                                    className="w-full bg-white border border-slate-200 rounded-lg p-1 text-center font-bold focus:outline-none"
                                  />
                                  {(item as any).maxReturnable !== undefined && (
                                    <span className="text-[9px] font-bold text-slate-400 mt-0.5">
                                      Max Returnable: {(item as any).maxReturnable}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={item.unitPrice}
                                  onChange={(e) => handleItemChange(idx, "unitPrice", parseFloat(e.target.value) || 0)}
                                  className="w-full bg-white border border-slate-200 rounded-lg p-1 text-right font-bold focus:outline-none"
                                />
                              </td>
                              <td className="p-2 text-right">
                                <input
                                  type="number"
                                  value={item.taxPercent}
                                  onChange={(e) => handleItemChange(idx, "taxPercent", parseFloat(e.target.value) || 0)}
                                  className="w-full bg-white border border-slate-200 rounded-lg p-1 text-right font-bold focus:outline-none"
                                />
                              </td>
                              <td className="p-2 text-center">
                                <select
                                  value={item.condition}
                                  onChange={(e) => handleItemChange(idx, "condition", e.target.value)}
                                  className="w-full bg-white border border-slate-200 rounded-lg p-1 font-bold text-slate-900 focus:outline-none"
                                >
                                  <option value="Damaged">Damaged</option>
                                  <option value="Good">Good</option>
                                  <option value="Expired">Expired</option>
                                  <option value="Wrong Item">Wrong Item</option>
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

                {/* Calculation Summary */}
                <div className="bg-slate-900 text-white p-3 rounded-2xl flex justify-between items-center text-xs">
                  <div>
                    <span className="text-slate-400">Subtotal: ₹{formTotals.subtotal}</span> | <span className="text-slate-400">GST Reversal: ₹{formTotals.totalTax}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] mr-2">Grand Total Return:</span>
                    <span className="text-base font-black text-rose-400">₹{formTotals.grandTotal}</span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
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
                    className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
                  >
                    {formLoading && <RefreshCw size={14} className="animate-spin" />}
                    Confirm & Post Return
                  </button>
                </div>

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
                  <p className="text-xs text-slate-500 font-mono">Supplier: {selectedReturn.supplier?.name} | Reason: {selectedReturn.returnReason}</p>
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
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Grand Total Value</span>
                    <p className="text-base font-black text-rose-700">₹{Number(selectedReturn.grandTotal).toFixed(2)}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 uppercase text-[10px] font-bold">Status</span>
                    <p className="text-sm font-bold text-emerald-700">{selectedReturn.status}</p>
                  </div>
                </div>

                {selectedReturn.items?.length > 0 && (
                  <div>
                    <h4 className="font-bold text-slate-700 mb-1">Returned Stock Items</h4>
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
                              <td className="p-2 text-center">{Number(i.quantityReturned)}</td>
                              <td className="p-2 text-right">₹{Number(i.unitPrice).toFixed(2)}</td>
                              <td className="p-2 text-right font-bold text-slate-900">₹{Number(i.lineTotal).toFixed(2)}</td>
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
