"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  History,
  Search,
  Filter,
  Download,
  RefreshCw,
  Eye,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  SlidersHorizontal,
  PackageX,
  AlertTriangle,
  FileText,
  User,
  Building2,
  Calendar,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  X,
  Link as LinkIcon,
  ExternalLink,
  ShieldCheck,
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

interface MovementItem {
  id: string;
  transactionNo: string;
  date: string;
  productId: string;
  productName: string;
  sku: string;
  barcode: string;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  sourceWarehouseName: string;
  destWarehouseName: string;
  movementType: string;
  transactionType: string;
  referenceType: string;
  referenceId: string | null;
  previousStock: number;
  quantity: number;
  newStock: number;
  unitCost: number;
  totalValue: number;
  remarks: string;
  status: string;
  user: string;
  userRole: string;
  createdAt: string;
}

export default function StockMovementsPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <StockMovementsPageContent />
    </PermissionGuard>
  );
}

function StockMovementsPageContent() {
  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [warehousesList, setWarehousesList] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Sorting State
  const [searchQuery, setSearchQuery] = useState("");
  const [filterWarehouse, setFilterWarehouse] = useState("All");
  const [filterMovementType, setFilterMovementType] = useState("All");
  const [filterReferenceType, setFilterReferenceType] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [sortBy, setSortBy] = useState<"createdAt" | "quantity" | "product" | "warehouse">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Selected Detail View Modal State
  const [selectedMovement, setSelectedMovement] = useState<MovementItem | null>(null);

  const currencySymbol = getCurrencySymbol();

  const fetchMovements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterWarehouse !== "All") params.append("warehouse", filterWarehouse);
      if (filterMovementType !== "All") params.append("movementType", filterMovementType);
      if (filterReferenceType !== "All") params.append("referenceType", filterReferenceType);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);

      params.append("sortBy", sortBy);
      params.append("sortOrder", sortOrder);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/inventory/transactions?${params}`);
      if (!res.ok) {
        if (res.status === 403) throw new Error("Access Denied: You do not have permission to view Stock Movements.");
        throw new Error(`Failed to fetch stock movements (HTTP ${res.status})`);
      }
      const json = await res.json();
      const list = Array.isArray(json) ? json : json.transactions || [];
      setMovements(list);
      setTotalCount(Array.isArray(json) ? json.length : json.total || list.length);
    } catch (err: any) {
      console.error("Fetch Movements Error:", err);
      setError(err?.message || "Failed to load stock movement audit log");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterWarehouse, filterMovementType, filterReferenceType, filterStatus, startDate, endDate, sortBy, sortOrder, currentPage, pageSize]);

  useEffect(() => {
    fetchMovements();
  }, [fetchMovements]);

  // Load warehouses list for dropdown
  useEffect(() => {
    async function loadWarehouses() {
      try {
        const res = await fetch("/api/warehouses");
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.warehouses || [];
          setWarehousesList(list.map((w: any) => w.name));
        }
      } catch (err) {
        console.error("Failed to load warehouses list", err);
      }
    }
    loadWarehouses();
  }, []);

  // Movement Badge Helper
  const getMovementBadge = (type: string) => {
    const t = type.toLowerCase();
    if (t.includes("purchase") || t.includes("increase")) return "bg-emerald-100 text-emerald-800 border-emerald-200";
    if (t.includes("sale")) return "bg-blue-100 text-blue-800 border-blue-200";
    if (t.includes("transfer")) return "bg-purple-100 text-purple-800 border-purple-200";
    if (t.includes("adjustment")) return "bg-amber-100 text-amber-800 border-amber-200";
    if (t.includes("damage") || t.includes("expired") || t.includes("lost")) return "bg-rose-100 text-rose-800 border-rose-200";
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  const handleExportCsv = () => {
    const params = new URLSearchParams();
    if (searchQuery) params.append("search", searchQuery);
    if (filterWarehouse !== "All") params.append("warehouse", filterWarehouse);
    if (filterMovementType !== "All") params.append("movementType", filterMovementType);
    params.append("format", "csv");
    window.open(`/api/inventory/transactions/export?${params}`, "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Stock Movement Tracking</>} subtitle="Complete audit trail of every stock addition, POS sale, transfer, adjustment, damage, and manual correction.">
          <button
              onClick={fetchMovements}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh</span>
            </button><button
              onClick={handleExportCsv}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md cursor-pointer"
            >
              <Download size={14} />
              <span>Export Audit CSV</span>
            </button>
        </PageHeader>
        <div className="bm-page-body">
        

        {/* Filter Controls Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {/* Search Input */}
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search by Transaction #, SKU, Barcode, Product..."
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
              {warehousesList.map((w) => (
                <option key={w} value={w}>{w}</option>
              ))}
            </select>

            {/* Movement Type Filter */}
            <select
              value={filterMovementType}
              onChange={(e) => { setFilterMovementType(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Movement Types</option>
              <option value="Opening Stock">Opening Stock</option>
              <option value="Purchase">Purchase</option>
              <option value="Sale">Sale</option>
              <option value="Transfer">Transfer</option>
              <option value="Adjustment Increase">Adjustment Increase</option>
              <option value="Adjustment Decrease">Adjustment Decrease</option>
              <option value="Damage">Damage</option>
              <option value="Expired">Expired</option>
              <option value="Lost">Lost</option>
            </select>

            {/* Status Filter */}
            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Pending">Pending</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs font-semibold text-slate-500">
            <div className="flex items-center gap-2">
              <span>Date Filter:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="py-1 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-mono text-[11px]"
              />
              <span>to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="py-1 px-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-mono text-[11px]"
              />
              {(startDate || endDate) && (
                <button onClick={() => { setStartDate(""); setEndDate(""); }} className="text-rose-600 hover:underline text-[11px]">
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span>Sort:</span>
              <button
                onClick={() => setSortBy("createdAt")}
                className={`px-2.5 py-1 rounded-lg ${sortBy === "createdAt" ? "bg-slate-900 text-white font-bold" : "bg-slate-100 hover:bg-slate-200 text-slate-700"}`}
              >
                Date
              </button>
              <button
                onClick={() => setSortBy("quantity")}
                className={`px-2.5 py-1 rounded-lg ${sortBy === "quantity" ? "bg-slate-900 text-white font-bold" : "bg-slate-100 hover:bg-slate-200 text-slate-700"}`}
              >
                Quantity
              </button>
              <button
                onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-mono text-[11px]"
              >
                {sortOrder === "asc" ? "↑ ASC" : "↓ DESC"}
              </button>
            </div>
          </div>
        </div>

        {/* Loading Skeletons */}
        {loading && movements.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* Movement Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Txn # & Date</th>
                    <th className="py-3.5 px-4">Product & SKU</th>
                    <th className="py-3.5 px-4">Warehouse</th>
                    <th className="py-3.5 px-4">Movement Type</th>
                    <th className="py-3.5 px-4 text-center">Prev Stock</th>
                    <th className="py-3.5 px-4 text-center">Qty Change</th>
                    <th className="py-3.5 px-4 text-center">New Stock</th>
                    <th className="py-3.5 px-4 text-right">Total Value</th>
                    <th className="py-3.5 px-4">Created By</th>
                    <th className="py-3.5 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Txn # & Date */}
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-[11px]">{m.transactionNo}</div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {new Date(m.createdAt).toLocaleString("en-IN", {
                            day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true
                          })}
                        </div>
                      </td>

                      {/* Product */}
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs">{m.productName}</div>
                        <div className="font-mono text-[10px] text-slate-400">SKU: {m.sku}</div>
                      </td>

                      {/* Warehouse */}
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {m.destWarehouseName !== m.warehouseName
                          ? `${m.sourceWarehouseName || m.warehouseName} ➔ ${m.destWarehouseName}`
                          : m.warehouseName}
                      </td>

                      {/* Movement Type */}
                      <td className="py-3 px-4">
                        <span className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full border ${getMovementBadge(m.movementType)}`}>
                          {m.movementType}
                        </span>
                      </td>

                      {/* Prev Stock */}
                      <td className="py-3 px-4 text-center font-mono text-slate-500">
                        {m.previousStock}
                      </td>

                      {/* Qty Change */}
                      <td className="py-3 px-4 text-center font-mono">
                        <span className={`font-black text-xs px-2 py-0.5 rounded-md ${
                          m.quantity > 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                        }`}>
                          {m.quantity > 0 ? `+${m.quantity}` : m.quantity} {m.unit}
                        </span>
                      </td>

                      {/* New Stock */}
                      <td className="py-3 px-4 text-center font-mono font-bold text-slate-900">
                        {m.newStock}
                      </td>

                      {/* Total Value */}
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {currencySymbol}{m.totalValue.toFixed(2)}
                      </td>

                      {/* Created By */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-800 text-[11px]">{m.user}</div>
                        <div className="text-[9px] text-slate-400 uppercase font-semibold">{m.userRole}</div>
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setSelectedMovement(m)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                        >
                          <Eye size={15} />
                        </button>
                      </td>
                    </tr>
                  ))}

                  {movements.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-12 text-center text-slate-400">
                        <History size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No stock movement transactions recorded yet.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {movements.length} of {totalCount} total audit movements</span>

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
                  disabled={movements.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── DETAIL VIEW MODAL ──────────────────────────────────────────────── */}
        {selectedMovement && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-100 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div>
                  <span className="font-mono font-bold text-xs text-emerald-600">{selectedMovement.transactionNo}</span>
                  <h3 className="font-black text-slate-900 text-lg">Stock Movement Details</h3>
                </div>
                <button onClick={() => setSelectedMovement(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {/* Immutable Lock Warning */}
              <div className="bg-slate-50 border border-slate-200 p-3 rounded-2xl flex items-center gap-2.5 text-xs text-slate-700">
                <ShieldCheck size={18} className="text-emerald-500 shrink-0" />
                <span>This stock movement record is <strong>immutable</strong> and locked in PostgreSQL audit trail.</span>
              </div>

              <div className="space-y-3 text-xs">
                {/* Product Info */}
                <div className="bg-slate-50 p-4 rounded-2xl space-y-1">
                  <span className="text-[10px] font-extrabold uppercase text-slate-400">Product Info</span>
                  <p className="font-black text-slate-900 text-sm">{selectedMovement.productName}</p>
                  <p className="font-mono text-slate-500 text-[11px]">SKU: {selectedMovement.sku} &nbsp;·&nbsp; Barcode: {selectedMovement.barcode || "N/A"}</p>
                </div>

                {/* Calculation Bar */}
                <div className="grid grid-cols-3 gap-3 text-center bg-slate-100 p-3 rounded-2xl font-mono">
                  <div>
                    <span className="text-[9px] font-extrabold uppercase text-slate-400 block">Previous Stock</span>
                    <span className="font-bold text-slate-700">{selectedMovement.previousStock}</span>
                  </div>
                  <div>
                    <span className="text-[9px] font-extrabold uppercase text-slate-400 block">Quantity Changed</span>
                    <span className={`font-black ${selectedMovement.quantity > 0 ? "text-emerald-600" : "text-rose-600"}`}>
                      {selectedMovement.quantity > 0 ? `+${selectedMovement.quantity}` : selectedMovement.quantity}
                    </span>
                  </div>
                  <div>
                    <span className="text-[9px] font-extrabold uppercase text-slate-400 block">New Stock Level</span>
                    <span className="font-black text-slate-900">{selectedMovement.newStock}</span>
                  </div>
                </div>

                {/* Metadata Details */}
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Warehouse</span>
                    <span className="font-bold text-slate-900">{selectedMovement.warehouseName}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Movement Type</span>
                    <span className="font-bold text-slate-900">{selectedMovement.movementType}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Unit Cost & Value</span>
                    <span className="font-bold text-slate-900">{currencySymbol}{selectedMovement.unitCost.toFixed(2)} (Total: {currencySymbol}{selectedMovement.totalValue.toFixed(2)})</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Created By</span>
                    <span className="font-bold text-slate-900">{selectedMovement.user} ({selectedMovement.userRole})</span>
                  </div>
                </div>

                {/* Remarks */}
                {selectedMovement.remarks && (
                  <div className="pt-2">
                    <span className="text-[10px] text-slate-400 font-bold uppercase block">Movement Remarks / Reason</span>
                    <p className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 italic">{selectedMovement.remarks}</p>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button
                  onClick={() => setSelectedMovement(null)}
                  className="px-5 py-2 bg-slate-900 text-white text-xs font-black rounded-xl"
                >
                  Close Window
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
