"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  SlidersHorizontal,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  FileText,
  User,
  Building2,
  Boxes,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  X,
  Check,
  Paperclip,
  Upload,
  AlertCircle,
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

interface AdjustmentItem {
  id: string;
  adjustmentNo: string;
  warehouseId: string;
  warehouseName: string;
  warehouseCode: string;
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  unit: string;
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  approvedById?: string;
  approvedByName?: string;
  adjustmentType: string;
  reason: string;
  remarks: string;
  oldQuantity: number;
  adjustmentQuantity: number;
  newQuantity: number;
  unitCost: number;
  totalValue: number;
  status: string;
  attachments: string[];
  createdAt: string;
  updatedAt: string;
  approvedAt?: string;
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

interface ProductOption {
  id: string;
  name: string;
  sku: string;
  unit: string;
  stock: number;
  purchasePrice: number;
}

export default function InventoryAdjustmentsPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <InventoryAdjustmentsContent />
    </PermissionGuard>
  );
}

function InventoryAdjustmentsContent() {
  const [adjustments, setAdjustments] = useState<AdjustmentItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [filterWarehouse, setFilterWarehouse] = useState("All");
  const [filterType, setFilterType] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [sortBy, setSortBy] = useState<"createdAt" | "adjustmentNo" | "product" | "quantity">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"create" | "detail" | "rejectPrompt" | null>(null);
  const [selectedAdjustment, setSelectedAdjustment] = useState<AdjustmentItem | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState("");

  // Create Form State
  const [formWarehouseId, setFormWarehouseId] = useState("");
  const [formProductId, setFormProductId] = useState("");
  const [formType, setFormType] = useState("Decrease");
  const [formQuantity, setFormQuantity] = useState("1");
  const [formReason, setFormReason] = useState("");
  const [formRemarks, setFormRemarks] = useState("");
  const [formAttachmentUrl, setFormAttachmentUrl] = useState("");
  const [formSubmitForApproval, setFormSubmitForApproval] = useState(true);

  const currencySymbol = getCurrencySymbol();

  const fetchAdjustments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterWarehouse !== "All") params.append("warehouse", filterWarehouse);
      if (filterType !== "All") params.append("adjustmentType", filterType);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      params.append("sortBy", sortBy);
      params.append("sortOrder", sortOrder);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/inventory/adjustments?${params}`);
      if (!res.ok) {
        if (res.status === 403) throw new Error("Access Denied: You do not have permission to view Inventory Adjustments.");
        throw new Error(`Failed to fetch inventory adjustments (HTTP ${res.status})`);
      }
      const json = await res.json();
      const list = Array.isArray(json) ? json : json.adjustments || [];
      setAdjustments(list);
      setTotalCount(Array.isArray(json) ? json.length : json.total || list.length);
    } catch (err: any) {
      console.error("Fetch Adjustments Error:", err);
      setError(err?.message || "Failed to load inventory adjustments");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterWarehouse, filterType, filterStatus, startDate, endDate, sortBy, sortOrder, currentPage, pageSize]);

  useEffect(() => {
    fetchAdjustments();
  }, [fetchAdjustments]);

  // Load Dropdown Options (Warehouses & Products)
  useEffect(() => {
    async function loadOptions() {
      try {
        const [whRes, prodRes] = await Promise.all([
          fetch("/api/warehouses"),
          fetch("/api/products?limit=1000"),
        ]);
        if (whRes.ok) {
          const whData = await whRes.json();
          const wList = Array.isArray(whData) ? whData : whData.warehouses || [];
          setWarehouses(wList.map((w: any) => ({ id: w.id, name: w.name, code: w.code })));
          if (wList.length > 0 && !formWarehouseId) setFormWarehouseId(wList[0].id);
        }
        if (prodRes.ok) {
          const prodData = await prodRes.json();
          const pList = Array.isArray(prodData) ? prodData : prodData.products || [];
          setProducts(pList.map((p: any) => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            unit: p.unit,
            stock: p.currentStock || p.stock || 0,
            purchasePrice: Number(p.purchasePrice),
          })));
          if (pList.length > 0 && !formProductId) setFormProductId(pList[0].id);
        }
      } catch (err) {
        console.error("Failed to load adjustment dropdown options", err);
      }
    }
    loadOptions();
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Approved":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Pending Approval":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Rejected":
        return "bg-rose-100 text-rose-800 border-rose-200";
      case "Cancelled":
        return "bg-slate-200 text-slate-700 border-slate-300";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  const resetCreateForm = () => {
    setFormType("Decrease");
    setFormQuantity("1");
    setFormReason("");
    setFormRemarks("");
    setFormAttachmentUrl("");
    setFormSubmitForApproval(true);
  };

  // Submit Create Adjustment
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formWarehouseId) return triggerToast("Warehouse is required", "error");
    if (!formProductId) return triggerToast("Product is required", "error");
    if (!formReason.trim()) return triggerToast("Reason is required", "error");

    const qty = parseInt(formQuantity, 10);
    if (isNaN(qty) || qty <= 0) return triggerToast("Adjustment Quantity must be a positive integer", "error");

    try {
      const res = await fetch("/api/inventory/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          warehouseId: formWarehouseId,
          productId: formProductId,
          adjustmentType: formType,
          reason: formReason.trim(),
          remarks: formRemarks.trim() || undefined,
          adjustmentQuantity: qty,
          attachments: formAttachmentUrl ? [formAttachmentUrl.trim()] : [],
          submitForApproval: formSubmitForApproval,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create inventory adjustment");
      }

      triggerToast(`Adjustment submitted successfully!`, "success");
      setActiveModal(null);
      resetCreateForm();
      fetchAdjustments();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Approve Adjustment Handler
  const handleApprove = async (adjId: string) => {
    try {
      const res = await fetch(`/api/inventory/adjustments/${adjId}/approve`, { method: "POST" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to approve adjustment");
      }
      triggerToast("Adjustment approved and stock updated!", "success");
      setActiveModal(null);
      fetchAdjustments();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Reject Adjustment Handler
  const handleRejectConfirm = async () => {
    if (!selectedAdjustment) return;
    try {
      const res = await fetch(`/api/inventory/adjustments/${selectedAdjustment.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: rejectReasonInput.trim() || "Rejected by Manager" }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to reject adjustment");
      }
      triggerToast("Adjustment rejected.", "info");
      setActiveModal(null);
      setRejectReasonInput("");
      fetchAdjustments();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (searchQuery) params.append("search", searchQuery);
    if (filterWarehouse !== "All") params.append("warehouse", filterWarehouse);
    if (filterStatus !== "All") params.append("status", filterStatus);
    params.append("format", "csv");
    window.open(`/api/inventory/adjustments/export?${params}`, "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Inventory Adjustments</>} subtitle="Process stock increases, damage write-offs, expiry entries, and manager approval workflows.">
          <button
              onClick={fetchAdjustments}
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
            </button><CanDo permission="inventory.view">
              <button
                onClick={() => { resetCreateForm(); setActiveModal("create"); }}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>New Adjustment Request</span>
              </button>
            </CanDo>
        </PageHeader>
        <div className="bm-page-body">
        
        {/* Toast Notification */}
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


        {/* Error Alert */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-800 flex items-start gap-4 shadow-sm animate-in fade-in">
            <AlertCircle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-extrabold text-sm text-rose-900">Adjustments Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchAdjustments}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Filter Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {/* Search Input */}
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search by Adjustment #, SKU, Product, Reason..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Warehouse Filter */}
            <select
              value={filterWarehouse}
              onChange={(e) => { setFilterWarehouse(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>{w.name}</option>
              ))}
            </select>

            {/* Type Filter */}
            <select
              value={filterType}
              onChange={(e) => { setFilterType(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Adjustment Types</option>
              <option value="Increase">Increase</option>
              <option value="Decrease">Decrease</option>
              <option value="Damage">Damage</option>
              <option value="Lost">Lost</option>
              <option value="Expired">Expired</option>
              <option value="Stock Count">Stock Count</option>
              <option value="Manual Correction">Manual Correction</option>
            </select>

            {/* Status Filter */}
            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Approval Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Pending Approval">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {/* Loading Skeletons */}
        {loading && adjustments.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* Adjustments Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Adjustment # & Date</th>
                    <th className="py-3.5 px-4">Product & SKU</th>
                    <th className="py-3.5 px-4">Warehouse</th>
                    <th className="py-3.5 px-4">Type & Reason</th>
                    <th className="py-3.5 px-4 text-center">Stock Change</th>
                    <th className="py-3.5 px-4 text-right">Total Value</th>
                    <th className="py-3.5 px-4 text-center">Approval Status</th>
                    <th className="py-3.5 px-4">Requested By</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {adjustments.map((adj) => (
                    <tr key={adj.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Adjustment # & Date */}
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-[11px]">{adj.adjustmentNo}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(adj.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </td>

                      {/* Product */}
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs">{adj.productName}</div>
                        <div className="font-mono text-[10px] text-slate-400">SKU: {adj.sku}</div>
                      </td>

                      {/* Warehouse */}
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {adj.warehouseName}
                      </td>

                      {/* Type & Reason */}
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900 block">{adj.adjustmentType}</span>
                        <span className="text-[10px] text-slate-500 truncate max-w-[140px] block" title={adj.reason}>{adj.reason}</span>
                      </td>

                      {/* Stock Change Bar */}
                      <td className="py-3 px-4 text-center font-mono">
                        <div className="flex items-center justify-center gap-1.5 text-[11px]">
                          <span className="text-slate-400">{adj.oldQuantity}</span>
                          <span>➔</span>
                          <span className={`font-black px-1.5 py-0.5 rounded-md ${adj.adjustmentQuantity > 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                            {adj.adjustmentQuantity > 0 ? `+${adj.adjustmentQuantity}` : adj.adjustmentQuantity}
                          </span>
                          <span>➔</span>
                          <span className="font-bold text-slate-900">{adj.newQuantity}</span>
                        </div>
                      </td>

                      {/* Total Value */}
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {currencySymbol}{adj.totalValue.toFixed(2)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${getStatusBadge(adj.status)}`}>
                          {adj.status}
                        </span>
                      </td>

                      {/* Requested By */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 text-[11px]">{adj.requestedByName}</div>
                        <div className="text-[9px] text-slate-400 font-semibold">{adj.requestedByRole}</div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => { setSelectedAdjustment(adj); setActiveModal("detail"); }}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="View Details"
                          >
                            <Eye size={15} />
                          </button>

                          <CanDo permission="inventory.approve">
                            {adj.status === "Pending Approval" && (
                              <button
                                onClick={() => handleApprove(adj.id)}
                                className="px-2 py-1 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-extrabold rounded-lg shadow-xs cursor-pointer flex items-center gap-1"
                              >
                                <Check size={12} /> Approve
                              </button>
                            )}
                          </CanDo>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {adjustments.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <SlidersHorizontal size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No inventory adjustments match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {adjustments.length} of {totalCount} total adjustments</span>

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
                  disabled={adjustments.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── CREATE ADJUSTMENT MODAL ────────────────────────────────────────── */}
        {activeModal === "create" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <SlidersHorizontal size={20} className="text-emerald-600" />
                  <span>Create Inventory Adjustment Request</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                {/* Warehouse */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Target Warehouse *</label>
                  <select
                    value={formWarehouseId}
                    onChange={(e) => setFormWarehouseId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                    ))}
                  </select>
                </div>

                {/* Product */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Target Product *</label>
                  <select
                    value={formProductId}
                    onChange={(e) => setFormProductId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} (SKU: {p.sku}) · Live Stock: {p.stock} {p.unit}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {/* Type */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Adjustment Type *</label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      <option value="Increase">Stock Increase</option>
                      <option value="Decrease">Stock Decrease</option>
                      <option value="Damage">Damage Write-off</option>
                      <option value="Expired">Expired Goods</option>
                      <option value="Lost">Lost / Theft</option>
                      <option value="Stock Count">Stock Audit Count</option>
                      <option value="Manual Correction">Manual Correction</option>
                    </select>
                  </div>

                  {/* Quantity */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Adjustment Qty *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={formQuantity}
                      onChange={(e) => setFormQuantity(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                {/* Reason */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Reason for Adjustment *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Physical inventory count mismatch in shelf 4"
                    value={formReason}
                    onChange={(e) => setFormReason(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                {/* Remarks */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Additional Internal Remarks</label>
                  <textarea
                    rows={2}
                    placeholder="Optional notes for approving store manager"
                    value={formRemarks}
                    onChange={(e) => setFormRemarks(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 resize-none"
                  />
                </div>

                {/* Attachment Path */}
                <div>
                  <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Supporting Document / Photo URL</label>
                  <div className="relative">
                    <Paperclip className="absolute left-3 top-3 text-slate-400" size={15} />
                    <input
                      type="text"
                      placeholder="e.g. https://storage.billmaster.com/docs/damage-report-9021.pdf"
                      value={formAttachmentUrl}
                      onChange={(e) => setFormAttachmentUrl(e.target.value)}
                      className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px] focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                {/* Submit Workflow Toggle */}
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={formSubmitForApproval}
                      onChange={(e) => setFormSubmitForApproval(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-violet-500"
                    />
                    <span>Submit directly for Manager Approval</span>
                  </label>
                </div>

                {/* Form Buttons */}
                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer"
                  >
                    Submit Adjustment
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── ADJUSTMENT DETAIL VIEW MODAL ──────────────────────────────────── */}
        {activeModal === "detail" && selectedAdjustment && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-100 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div>
                  <span className="font-mono font-bold text-xs text-emerald-600">{selectedAdjustment.adjustmentNo}</span>
                  <h3 className="font-black text-slate-900 text-lg">Adjustment Details</h3>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {/* Status Header */}
              <div className="flex items-center justify-between bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-extrabold block">Current Status</span>
                  <span className={`text-xs font-black px-2.5 py-0.5 rounded-full border ${getStatusBadge(selectedAdjustment.status)}`}>
                    {selectedAdjustment.status}
                  </span>
                </div>

                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase font-extrabold block">Adjustment Value</span>
                  <span className="font-black text-slate-900 text-sm">{currencySymbol}{selectedAdjustment.totalValue.toFixed(2)}</span>
                </div>
              </div>

              {/* Calculation Bar */}
              <div className="grid grid-cols-3 gap-3 text-center bg-slate-100 p-3 rounded-2xl font-mono text-xs">
                <div>
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 block">Old Stock</span>
                  <span className="font-bold text-slate-700">{selectedAdjustment.oldQuantity}</span>
                </div>
                <div>
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 block">Adjustment Delta</span>
                  <span className={`font-black ${selectedAdjustment.adjustmentQuantity > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {selectedAdjustment.adjustmentQuantity > 0 ? `+${selectedAdjustment.adjustmentQuantity}` : selectedAdjustment.adjustmentQuantity}
                  </span>
                </div>
                <div>
                  <span className="text-[9px] font-extrabold uppercase text-slate-400 block">New Stock Level</span>
                  <span className="font-black text-slate-900">{selectedAdjustment.newQuantity}</span>
                </div>
              </div>

              {/* Product & Warehouse */}
              <div className="space-y-2 text-xs">
                <div className="bg-slate-50 p-3.5 rounded-2xl space-y-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Target Product</span>
                  <p className="font-black text-slate-900">{selectedAdjustment.productName}</p>
                  <p className="font-mono text-slate-500 text-[11px]">SKU: {selectedAdjustment.sku} &nbsp;·&nbsp; Warehouse: {selectedAdjustment.warehouseName}</p>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Reason</span>
                    <p className="font-bold text-slate-900">{selectedAdjustment.reason}</p>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Requested By</span>
                    <p className="font-bold text-slate-900">{selectedAdjustment.requestedByName} ({selectedAdjustment.requestedByRole})</p>
                  </div>
                </div>

                {selectedAdjustment.approvedByName && (
                  <div className="pt-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Approved / Reviewed By</span>
                    <p className="font-bold text-slate-900">{selectedAdjustment.approvedByName} ({new Date(selectedAdjustment.approvedAt || "").toLocaleString()})</p>
                  </div>
                )}

                {selectedAdjustment.remarks && (
                  <div className="pt-1">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Remarks</span>
                    <p className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 italic">{selectedAdjustment.remarks}</p>
                  </div>
                )}
              </div>

              {/* Modal Bottom Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                  Close Window
                </button>

                <CanDo permission="inventory.approve">
                  {selectedAdjustment.status === "Pending Approval" && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => { setActiveModal("rejectPrompt"); }}
                        className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold rounded-xl cursor-pointer"
                      >
                        Reject Request
                      </button>
                      <button
                        onClick={() => handleApprove(selectedAdjustment.id)}
                        className="px-4 py-1.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer"
                      >
                        Approve & Apply Stock
                      </button>
                    </div>
                  )}
                </CanDo>
              </div>
            </div>
          </div>
        )}

        {/* ── REJECT PROMPT MODAL ───────────────────────────────────────────── */}
        {activeModal === "rejectPrompt" && selectedAdjustment && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 mx-auto flex items-center justify-center font-bold">
                <XCircle size={24} />
              </div>
              <h3 className="font-extrabold text-base text-slate-900">Reject Adjustment #{selectedAdjustment.adjustmentNo}?</h3>
              <textarea
                rows={3}
                placeholder="Enter rejection reason for auditing..."
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-rose-500 text-left resize-none"
              />
              <div className="flex justify-center gap-3 pt-2">
                <button onClick={() => setActiveModal("detail")} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                  Back
                </button>
                <button onClick={handleRejectConfirm} className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer">
                  Confirm Rejection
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
