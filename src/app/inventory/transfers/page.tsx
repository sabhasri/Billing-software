"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  ArrowLeftRight,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  CheckCircle2,
  XCircle,
  Truck,
  PackageCheck,
  Building2,
  Boxes,
  Clock,
  AlertTriangle,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  X,
  Check,
  Calendar,
  AlertCircle,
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

interface TransferItemRow {
  id?: string;
  productId: string;
  productName?: string;
  sku?: string;
  unit?: string;
  sourceCurrentStock?: number;
  destCurrentStock?: number;
  requestedQuantity: number;
  approvedQuantity?: number;
  shippedQuantity?: number;
  receivedQuantity?: number;
  damagedQuantity?: number;
  remarks?: string;
}

interface StockTransferItem {
  id: string;
  transferNo: string;
  sourceWarehouseId: string;
  sourceWarehouseName: string;
  sourceWarehouseCode: string;
  destinationWarehouseId: string;
  destinationWarehouseName: string;
  destinationWarehouseCode: string;
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  approvedById?: string;
  approvedByName?: string;
  receivedById?: string;
  receivedByName?: string;
  status: string;
  priority: string;
  remarks: string;
  expectedTransferDate?: string;
  shippedAt?: string;
  receivedAt?: string;
  createdAt: string;
  updatedAt: string;
  totalItemsCount: number;
  totalRequestedQty: number;
  totalShippedQty: number;
  totalReceivedQty: number;
  totalValue: number;
  items: TransferItemRow[];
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

export default function StockTransfersPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <StockTransfersContent />
    </PermissionGuard>
  );
}

function StockTransfersContent() {
  const [transfers, setTransfers] = useState<StockTransferItem[]>([]);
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
  const [filterSource, setFilterSource] = useState("All");
  const [filterDestination, setFilterDestination] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterPriority, setFilterPriority] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [sortBy, setSortBy] = useState<"createdAt" | "transferNo" | "priority" | "status">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"create" | "detail" | "receiveModal" | null>(null);
  const [selectedTransfer, setSelectedTransfer] = useState<StockTransferItem | null>(null);
  const [receiveInputs, setReceiveInputs] = useState<Record<string, { receivedQuantity: number; damagedQuantity: number }>>({});

  // Create Form State
  const [formSourceId, setFormSourceId] = useState("");
  const [formDestinationId, setFormDestinationId] = useState("");
  const [formPriority, setFormPriority] = useState("Normal");
  const [formExpectedDate, setFormExpectedDate] = useState("");
  const [formRemarks, setFormRemarks] = useState("");
  const [formItems, setFormItems] = useState<{ productId: string; requestedQuantity: number }[]>([
    { productId: "", requestedQuantity: 1 },
  ]);

  const currencySymbol = getCurrencySymbol();

  const fetchTransfers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterSource !== "All") params.append("sourceWarehouse", filterSource);
      if (filterDestination !== "All") params.append("destinationWarehouse", filterDestination);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (filterPriority !== "All") params.append("priority", filterPriority);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      params.append("sortBy", sortBy);
      params.append("sortOrder", sortOrder);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/transfers?${params}`);
      if (!res.ok) {
        if (res.status === 403) throw new Error("Access Denied: You do not have permission to view Stock Transfers.");
        throw new Error(`Failed to fetch stock transfers (HTTP ${res.status})`);
      }
      const json = await res.json();
      const list = Array.isArray(json) ? json : json.transfers || [];
      setTransfers(list);
      setTotalCount(Array.isArray(json) ? json.length : json.total || list.length);
    } catch (err: any) {
      console.error("Fetch Transfers Error:", err);
      setError(err?.message || "Failed to load stock transfers");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterSource, filterDestination, filterStatus, filterPriority, startDate, endDate, sortBy, sortOrder, currentPage, pageSize]);

  useEffect(() => {
    fetchTransfers();
  }, [fetchTransfers]);

  // Load Dropdown Options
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
          if (wList.length > 0 && !formSourceId) {
            setFormSourceId(wList[0].id);
            if (wList.length > 1) setFormDestinationId(wList[1].id);
          }
        }
        if (prodRes.ok) {
          const prodData = await prodRes.json();
          const pList = Array.isArray(prodData) ? prodData : prodData.products || [];
          const mappedProds = pList.map((p: any) => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            unit: p.unit,
            stock: p.currentStock || p.stock || 0,
            purchasePrice: Number(p.purchasePrice),
          }));
          setProducts(mappedProds);
          if (mappedProds.length > 0) {
            setFormItems([{ productId: mappedProds[0].id, requestedQuantity: 1 }]);
          }
        }
      } catch (err) {
        console.error("Failed to load transfer dropdown options", err);
      }
    }
    loadOptions();
  }, []);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "Draft":
        return "bg-slate-100 text-slate-700 border-slate-200";
      case "Pending Approval":
        return "bg-amber-100 text-amber-800 border-amber-200";
      case "Approved":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "In Transit":
        return "bg-purple-100 text-purple-800 border-purple-200";
      case "Completed":
        return "bg-emerald-100 text-emerald-800 border-emerald-200";
      case "Partially Received":
        return "bg-teal-100 text-teal-800 border-teal-200";
      case "Rejected":
        return "bg-rose-100 text-rose-800 border-rose-200";
      case "Cancelled":
        return "bg-slate-200 text-slate-600 border-slate-300";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  const getPriorityBadge = (prio: string) => {
    switch (prio) {
      case "Urgent":
        return "bg-rose-600 text-white";
      case "High":
        return "bg-amber-500 text-white";
      case "Normal":
        return "bg-slate-800 text-white";
      default:
        return "bg-slate-200 text-slate-700";
    }
  };

  const addFormItem = () => {
    if (products.length > 0) {
      setFormItems([...formItems, { productId: products[0].id, requestedQuantity: 1 }]);
    }
  };

  const removeFormItem = (index: number) => {
    if (formItems.length === 1) return triggerToast("At least one product item is required", "error");
    setFormItems(formItems.filter((_, i) => i !== index));
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSourceId) return triggerToast("Source Warehouse is required", "error");
    if (!formDestinationId) return triggerToast("Destination Warehouse is required", "error");
    if (formSourceId === formDestinationId) return triggerToast("Source and Destination warehouses cannot be the same", "error");

    for (const item of formItems) {
      if (!item.productId) return triggerToast("Product selection is required for all item rows", "error");
      if (item.requestedQuantity <= 0) return triggerToast("Requested Quantity must be greater than zero", "error");
    }

    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceWarehouseId: formSourceId,
          destinationWarehouseId: formDestinationId,
          priority: formPriority,
          expectedTransferDate: formExpectedDate || undefined,
          remarks: formRemarks.trim() || undefined,
          items: formItems,
          submitForApproval: true,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create stock transfer");
      }

      triggerToast("Stock Transfer request submitted successfully!", "success");
      setActiveModal(null);
      fetchTransfers();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleApprove = async (id: string) => {
    try {
      const res = await fetch(`/api/transfers/${id}/approve`, { method: "POST" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to approve transfer");
      }
      triggerToast("Stock Transfer approved!", "success");
      setActiveModal(null);
      fetchTransfers();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleShip = async (id: string) => {
    try {
      const res = await fetch(`/api/transfers/${id}/ship`, { method: "POST" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to ship transfer");
      }
      triggerToast("Shipment dispatched! Status updated to In Transit.", "success");
      setActiveModal(null);
      fetchTransfers();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleOpenReceive = (t: StockTransferItem) => {
    setSelectedTransfer(t);
    const initialInputs: Record<string, { receivedQuantity: number; damagedQuantity: number }> = {};
    for (const item of t.items) {
      const shipQty = item.shippedQuantity || item.requestedQuantity;
      initialInputs[item.id!] = { receivedQuantity: shipQty, damagedQuantity: 0 };
    }
    setReceiveInputs(initialInputs);
    setActiveModal("receiveModal");
  };

  const handleReceiveSubmit = async () => {
    if (!selectedTransfer) return;
    try {
      const payloadItems = Object.entries(receiveInputs).map(([itemId, val]) => ({
        itemId,
        receivedQuantity: val.receivedQuantity,
        damagedQuantity: val.damagedQuantity,
      }));

      const res = await fetch(`/api/transfers/${selectedTransfer.id}/receive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: payloadItems }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to receive transfer shipment");
      }

      triggerToast("Transfer received and destination inventory updated!", "success");
      setActiveModal(null);
      fetchTransfers();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (searchQuery) params.append("search", searchQuery);
    if (filterSource !== "All") params.append("sourceWarehouse", filterSource);
    if (filterDestination !== "All") params.append("destinationWarehouse", filterDestination);
    if (filterStatus !== "All") params.append("status", filterStatus);
    params.append("format", "csv");
    window.open(`/api/transfers/export?${params}`, "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Inter-Warehouse Stock Transfers</>} subtitle="Manage multi-step warehouse stock requests, manager approvals, outbound shipments, and destination receiving.">
          <button
              onClick={fetchTransfers}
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
                onClick={() => setActiveModal("create")}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Create Transfer Request</span>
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
              <h3 className="font-extrabold text-sm text-rose-900">Transfers Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchTransfers}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {/* Search */}
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search by Transfer #, Product Name, SKU, Reason..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Source Wh */}
            <select
              value={filterSource}
              onChange={(e) => { setFilterSource(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Source Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>{w.name}</option>
              ))}
            </select>

            {/* Destination Wh */}
            <select
              value={filterDestination}
              onChange={(e) => { setFilterDestination(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Destination Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>{w.name}</option>
              ))}
            </select>

            {/* Status */}
            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Draft">Draft</option>
              <option value="Pending Approval">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="In Transit">In Transit</option>
              <option value="Completed">Completed</option>
              <option value="Rejected">Rejected</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        {/* Loading Skeletons */}
        {loading && transfers.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* Transfers Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Transfer # & Date</th>
                    <th className="py-3.5 px-4">Route (Source ➔ Destination)</th>
                    <th className="py-3.5 px-4 text-center">Priority</th>
                    <th className="py-3.5 px-4 text-center">Items Count</th>
                    <th className="py-3.5 px-4 text-center">Total Requested Qty</th>
                    <th className="py-3.5 px-4 text-right">Transfer Value</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4">Requested By</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {transfers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Transfer # */}
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-[11px]">{t.transferNo}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(t.createdAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </td>

                      {/* Route */}
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
                          <span>{t.sourceWarehouseName}</span>
                          <ArrowLeftRight size={12} className="text-emerald-500 shrink-0" />
                          <span className="text-emerald-700">{t.destinationWarehouseName}</span>
                        </div>
                      </td>

                      {/* Priority */}
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${getPriorityBadge(t.priority)}`}>
                          {t.priority}
                        </span>
                      </td>

                      {/* Items Count */}
                      <td className="py-3 px-4 text-center font-mono text-slate-700 font-bold">
                        {t.totalItemsCount} products
                      </td>

                      {/* Total Qty */}
                      <td className="py-3 px-4 text-center font-mono font-black text-slate-900">
                        {t.totalRequestedQty}
                      </td>

                      {/* Value */}
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {currencySymbol}{t.totalValue.toFixed(2)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${getStatusBadge(t.status)}`}>
                          {t.status}
                        </span>
                      </td>

                      {/* Requested By */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 text-[11px]">{t.requestedByName}</div>
                        <div className="text-[9px] text-slate-400 font-semibold">{t.requestedByRole}</div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => { setSelectedTransfer(t); setActiveModal("detail"); }}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="View Details"
                          >
                            <Eye size={15} />
                          </button>

                          <CanDo permission="inventory.approve">
                            {t.status === "Pending Approval" && (
                              <button
                                onClick={() => handleApprove(t.id)}
                                className="px-2 py-1 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-extrabold rounded-lg cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                          </CanDo>

                          {t.status === "Approved" && (
                            <button
                              onClick={() => handleShip(t.id)}
                              className="px-2 py-1 bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-extrabold rounded-lg cursor-pointer flex items-center gap-1"
                            >
                              <Truck size={12} /> Ship
                            </button>
                          )}

                          {t.status === "In Transit" && (
                            <button
                              onClick={() => handleOpenReceive(t)}
                              className="px-2 py-1 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-extrabold rounded-lg cursor-pointer flex items-center gap-1"
                            >
                              <PackageCheck size={12} /> Receive
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {transfers.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <ArrowLeftRight size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No stock transfers match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {transfers.length} of {totalCount} total transfers</span>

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
                  disabled={transfers.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── CREATE TRANSFER MODAL ─────────────────────────────────────────── */}
        {activeModal === "create" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <ArrowLeftRight size={20} className="text-emerald-600" />
                  <span>Create Inter-Warehouse Stock Transfer Request</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Source Warehouse */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Source Warehouse (Origin) *</label>
                    <select
                      value={formSourceId}
                      onChange={(e) => setFormSourceId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                      ))}
                    </select>
                  </div>

                  {/* Destination Warehouse */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Destination Warehouse (Target) *</label>
                    <select
                      value={formDestinationId}
                      onChange={(e) => setFormDestinationId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name} ({w.code})</option>
                      ))}
                    </select>
                  </div>

                  {/* Priority */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Transfer Priority *</label>
                    <select
                      value={formPriority}
                      onChange={(e) => setFormPriority(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      <option value="Low">Low</option>
                      <option value="Normal">Normal</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>

                  {/* Expected Date */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Expected Transfer Date</label>
                    <input
                      type="date"
                      value={formExpectedDate}
                      onChange={(e) => setFormExpectedDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                {/* Transfer Products List */}
                <div className="pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="block text-[11px] font-extrabold uppercase text-slate-600">Transfer Items & Quantities *</span>
                    <button
                      type="button"
                      onClick={addFormItem}
                      className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={13} /> Add Item Row
                    </button>
                  </div>

                  {formItems.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                      <div className="flex-1">
                        <label className="block text-[9px] font-extrabold uppercase text-slate-400 mb-0.5">Product</label>
                        <select
                          value={item.productId}
                          onChange={(e) => {
                            const copy = [...formItems];
                            copy[idx].productId = e.target.value;
                            setFormItems(copy);
                          }}
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>{p.name} (SKU: {p.sku})</option>
                          ))}
                        </select>
                      </div>

                      <div className="w-32">
                        <label className="block text-[9px] font-extrabold uppercase text-slate-400 mb-0.5">Requested Qty</label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={item.requestedQuantity}
                          onChange={(e) => {
                            const copy = [...formItems];
                            copy[idx].requestedQuantity = parseInt(e.target.value, 10) || 1;
                            setFormItems(copy);
                          }}
                          className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-mono font-bold focus:ring-2 focus:ring-violet-500 text-center"
                        />
                      </div>

                      {formItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeFormItem(idx)}
                          className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg mt-3"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Form Buttons */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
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
                    Submit Transfer Request
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── TRANSFER DETAIL MODAL ─────────────────────────────────────────── */}
        {activeModal === "detail" && selectedTransfer && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-100 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div>
                  <span className="font-mono font-bold text-xs text-emerald-600">{selectedTransfer.transferNo}</span>
                  <h3 className="font-black text-slate-900 text-lg">Transfer Timeline & Items</h3>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {/* Multi-step Timeline */}
              <div className="grid grid-cols-4 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-200 text-center text-xs">
                <div className="font-extrabold text-emerald-600">1. Created</div>
                <div className={selectedTransfer.status !== "Draft" && selectedTransfer.status !== "Pending Approval" ? "font-extrabold text-emerald-600" : "text-slate-400"}>
                  2. Approved
                </div>
                <div className={selectedTransfer.status === "In Transit" || selectedTransfer.status === "Completed" ? "font-extrabold text-purple-600" : "text-slate-400"}>
                  3. In Transit
                </div>
                <div className={selectedTransfer.status === "Completed" ? "font-extrabold text-emerald-600" : "text-slate-400"}>
                  4. Completed
                </div>
              </div>

              {/* Items Table */}
              <div className="space-y-2 text-xs">
                <h4 className="font-extrabold text-slate-900">Transfer Products List</h4>
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b text-[10px] uppercase text-slate-400 font-extrabold">
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3 text-center">Source Stock</th>
                        <th className="py-2.5 px-3 text-center">Dest Stock</th>
                        <th className="py-2.5 px-3 text-center">Requested Qty</th>
                        <th className="py-2.5 px-3 text-center">Shipped</th>
                        <th className="py-2.5 px-3 text-center">Received</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium">
                      {selectedTransfer.items.map((i) => (
                        <tr key={i.id}>
                          <td className="py-2.5 px-3 font-bold text-slate-900">{i.productName} <span className="font-mono text-[10px] text-slate-400 block">{i.sku}</span></td>
                          <td className="py-2.5 px-3 text-center font-mono">{i.sourceCurrentStock}</td>
                          <td className="py-2.5 px-3 text-center font-mono">{i.destCurrentStock}</td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold text-slate-900">{i.requestedQuantity}</td>
                          <td className="py-2.5 px-3 text-center font-mono">{i.shippedQuantity || "—"}</td>
                          <td className="py-2.5 px-3 text-center font-mono">{i.receivedQuantity || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Modal Bottom Actions */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                  Close Window
                </button>

                <div className="flex items-center gap-2">
                  <CanDo permission="inventory.approve">
                    {selectedTransfer.status === "Pending Approval" && (
                      <button onClick={() => handleApprove(selectedTransfer.id)} className="px-4 py-2 bg-violet-600 text-white text-xs font-black rounded-xl">
                        Approve Transfer
                      </button>
                    )}
                  </CanDo>

                  {selectedTransfer.status === "Approved" && (
                    <button onClick={() => handleShip(selectedTransfer.id)} className="px-4 py-2 bg-purple-600 text-white text-xs font-black rounded-xl flex items-center gap-1">
                      <Truck size={14} /> Dispatch Shipment
                    </button>
                  )}

                  {selectedTransfer.status === "In Transit" && (
                    <button onClick={() => handleOpenReceive(selectedTransfer)} className="px-4 py-2 bg-violet-600 text-white text-xs font-black rounded-xl flex items-center gap-1">
                      <PackageCheck size={14} /> Receive Shipment
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── RECEIVE MODAL ─────────────────────────────────────────────────── */}
        {activeModal === "receiveModal" && selectedTransfer && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full border border-slate-100 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div>
                  <span className="font-mono font-bold text-xs text-emerald-600">{selectedTransfer.transferNo}</span>
                  <h3 className="font-black text-slate-900 text-lg">Receive Transfer Shipment</h3>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {selectedTransfer.items.map((item) => (
                  <div key={item.id} className="bg-slate-50 p-3.5 rounded-2xl space-y-2 border border-slate-200">
                    <p className="font-extrabold text-slate-900">{item.productName}</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase">Received Quantity</label>
                        <input
                          type="number"
                          min="0"
                          value={receiveInputs[item.id!]?.receivedQuantity ?? item.shippedQuantity}
                          onChange={(e) => {
                            setReceiveInputs({
                              ...receiveInputs,
                              [item.id!]: {
                                ...receiveInputs[item.id!],
                                receivedQuantity: parseInt(e.target.value, 10) || 0,
                              },
                            });
                          }}
                          className="w-full px-3 py-1.5 bg-white border rounded-xl font-mono font-bold text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase">Damaged Quantity</label>
                        <input
                          type="number"
                          min="0"
                          value={receiveInputs[item.id!]?.damagedQuantity ?? 0}
                          onChange={(e) => {
                            setReceiveInputs({
                              ...receiveInputs,
                              [item.id!]: {
                                ...receiveInputs[item.id!],
                                damagedQuantity: parseInt(e.target.value, 10) || 0,
                              },
                            });
                          }}
                          className="w-full px-3 py-1.5 bg-white border rounded-xl font-mono font-bold text-center text-rose-600"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                  Cancel
                </button>
                <button onClick={handleReceiveSubmit} className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                  Confirm Receipt & Update Stock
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
