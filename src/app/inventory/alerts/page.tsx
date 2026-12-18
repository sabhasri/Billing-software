"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  AlertTriangle,
  AlertCircle,
  PackageX,
  TrendingDown,
  ShoppingCart,
  RefreshCw,
  Search,
  Download,
  Eye,
  Plus,
  Boxes,
  Truck,
  CheckCircle2,
  Calendar,
  Clock,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Zap,
  Building2,
  X,
  ArrowRight,
  ShieldCheck,
  FileSpreadsheet,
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

interface AlertProduct {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  manufacturerBarcode?: string;
  internalBarcode?: string;
  barcodeSource?: string;
  category: string;
  warehouseId?: string;
  warehouseName: string;
  currentStock: number;
  minStock: number;
  reorderLevel: number;
  maximumStock: number;
  reorderQuantity: number;
  economicOrderQuantity: number;
  leadTimeDays: number;
  autoReorder: boolean;
  stockStatus: "In Stock" | "Low Stock" | "Critical Stock" | "Out of Stock" | "Overstock";
  lastReorderDate?: string;
  preferredSupplierId?: string;
  preferredSupplierName: string;
  preferredSupplierPhone?: string;
  recommendedReorderQuantity: number;
  purchasePrice: number;
  sellingPrice: number;
}

interface AlertSummary {
  totalAlerts: number;
  lowStockCount: number;
  criticalStockCount: number;
  outOfStockCount: number;
  overstockCount: number;
  pendingReordersCount: number;
  todayReordersCount: number;
}

interface ForecastItem {
  productId: string;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  warehouseName: string;
  preferredSupplierName: string;
  currentStock: number;
  minStock: number;
  reorderLevel: number;
  maximumStock: number;
  leadTimeDays: number;
  stockStatus: string;
  totalSold30Days: number;
  averageDailySales: number;
  weeklyUsage: number;
  monthlyUsage: number;
  estimatedDaysRemaining: number;
  suggestedReorderDate?: string;
  suggestedOrderQuantity: number;
}

export default function LowStockAlertsPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <LowStockAlertsContent />
    </PermissionGuard>
  );
}

function LowStockAlertsContent() {
  const [summary, setSummary] = useState<AlertSummary>({
    totalAlerts: 0,
    lowStockCount: 0,
    criticalStockCount: 0,
    outOfStockCount: 0,
    overstockCount: 0,
    pendingReordersCount: 0,
    todayReordersCount: 0,
  });

  const [products, setProducts] = useState<AlertProduct[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dropdowns
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<string[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [filterWarehouse, setFilterWarehouse] = useState("All");
  const [filterSupplier, setFilterSupplier] = useState("All");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"forecast" | "singleReorder" | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<AlertProduct | null>(null);
  const [forecastData, setForecastData] = useState<ForecastItem | null>(null);
  const [reorderQtyInput, setReorderQtyInput] = useState<number>(50);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterWarehouse !== "All") params.append("warehouse", filterWarehouse);
      if (filterSupplier !== "All") params.append("supplier", filterSupplier);
      if (filterCategory !== "All") params.append("category", filterCategory);
      if (filterStatus !== "All") params.append("status", filterStatus);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/inventory/alerts?${params}`);
      if (!res.ok) {
        if (res.status === 403) throw new Error("Access Denied: You do not have permission to view inventory alerts.");
        throw new Error(`Failed to fetch inventory alerts (HTTP ${res.status})`);
      }
      const data = await res.json();
      setSummary(data.summary);
      setProducts(data.products || []);
      setTotalCount(data.total || 0);
    } catch (err: any) {
      console.error("Fetch Alerts Error:", err);
      setError(err?.message || "Failed to load low stock alerts");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterWarehouse, filterSupplier, filterCategory, filterStatus, currentPage, pageSize]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  // Load Dropdowns
  useEffect(() => {
    async function loadDropdowns() {
      try {
        const [whRes, supRes, catRes] = await Promise.all([
          fetch("/api/warehouses"),
          fetch("/api/suppliers"),
          fetch("/api/categories"),
        ]);
        if (whRes.ok) {
          const wData = await whRes.json();
          setWarehouses(Array.isArray(wData) ? wData : wData.warehouses || []);
        }
        if (supRes.ok) {
          const sData = await supRes.json();
          setSuppliers(Array.isArray(sData) ? sData : sData.suppliers || []);
        }
        if (catRes.ok) {
          const cData = await catRes.json();
          const cList = Array.isArray(cData) ? cData : cData.categories || [];
          setCategories(cList.map((c: any) => c.name || c));
        }
      } catch (err) {
        console.error("Failed to load filter dropdowns", err);
      }
    }
    loadDropdowns();
  }, []);

  const getStatusBadge = (st: string) => {
    switch (st) {
      case "Out of Stock":
        return "bg-rose-600 text-white font-black";
      case "Critical Stock":
        return "bg-rose-100 text-rose-800 border-rose-300 font-extrabold";
      case "Low Stock":
        return "bg-amber-100 text-amber-900 border-amber-300 font-extrabold";
      case "Overstock":
        return "bg-blue-100 text-blue-800 border-blue-300 font-bold";
      case "In Stock":
        return "bg-emerald-100 text-emerald-800 border-emerald-300 font-bold";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200 font-medium";
    }
  };

  const handleOpenForecast = async (p: AlertProduct) => {
    setSelectedProduct(p);
    try {
      const res = await fetch(`/api/inventory/forecast?productId=${p.id}`);
      if (res.ok) {
        const list = await res.json();
        if (Array.isArray(list) && list.length > 0) {
          setForecastData(list[0]);
        }
      }
    } catch (err) {
      console.error("Forecast fetch error", err);
    }
    setActiveModal("forecast");
  };

  const handleGenerateSinglePO = async (p: AlertProduct) => {
    setSelectedProduct(p);
    setReorderQtyInput(p.recommendedReorderQuantity || 50);
    setActiveModal("singleReorder");
  };

  const submitSinglePO = async () => {
    if (!selectedProduct) return;
    try {
      const res = await fetch("/api/inventory/reorder/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProduct.id,
          supplierId: selectedProduct.preferredSupplierId || undefined,
          quantity: reorderQtyInput,
          warehouseId: selectedProduct.warehouseId || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to generate Purchase Order draft");
      }

      triggerToast(`Purchase Order Draft created for "${selectedProduct.name}"!`, "success");
      setActiveModal(null);
      fetchAlerts();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleBulkReorder = async () => {
    if (!confirm("Automatically generate Purchase Order drafts for all low stock items grouped by supplier?")) return;
    try {
      const res = await fetch("/api/inventory/reorder/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to execute bulk reorder");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      fetchAlerts();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    window.open(`/api/inventory/reports/low-stock?format=csv&status=${filterStatus}`, "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Low Stock Alerts & Auto-Reorder Management</>} subtitle="Real-time monitoring of min/max thresholds, automated purchase requisitions, and inventory forecasting.">
          <button
              onClick={fetchAlerts}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-amber-500" : ""} />
              <span>Refresh Alerts</span>
            </button><button
              onClick={handleExportCsv}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button><CanDo permission="purchases.create">
              <button
                onClick={handleBulkReorder}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-amber-600/20 cursor-pointer"
              >
                <Zap size={16} />
                <span>Bulk Auto-Reorder</span>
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
            <Sparkles size={16} className="text-amber-400" />
            <span>{toast.message}</span>
          </div>
        )}


        {/* Dashboard Overview Cards */}
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Card 1: Low Stock */}
          <div className="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-amber-700 text-[10px] font-black uppercase tracking-wider">
              <span>Low Stock</span>
              <AlertTriangle size={15} className="text-amber-600" />
            </div>
            <div className="text-2xl font-black text-amber-950 font-mono">{summary.lowStockCount}</div>
            <p className="text-[10px] font-bold text-amber-700/80">Below Reorder Level</p>
          </div>

          {/* Card 2: Critical Stock */}
          <div className="bg-rose-50/80 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-rose-700 text-[10px] font-black uppercase tracking-wider">
              <span>Critical Stock</span>
              <AlertCircle size={15} className="text-rose-600" />
            </div>
            <div className="text-2xl font-black text-rose-950 font-mono">{summary.criticalStockCount}</div>
            <p className="text-[10px] font-bold text-rose-700/80">At or Below Minimum</p>
          </div>

          {/* Card 3: Out of Stock */}
          <div className="bg-rose-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-rose-200 text-[10px] font-black uppercase tracking-wider">
              <span>Out of Stock</span>
              <PackageX size={15} className="text-rose-400" />
            </div>
            <div className="text-2xl font-black text-white font-mono">{summary.outOfStockCount}</div>
            <p className="text-[10px] font-bold text-rose-300">Stock = 0 Units</p>
          </div>

          {/* Card 4: Overstock */}
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-blue-700 text-[10px] font-black uppercase tracking-wider">
              <span>Overstock</span>
              <Boxes size={15} className="text-blue-600" />
            </div>
            <div className="text-2xl font-black text-blue-950 font-mono">{summary.overstockCount}</div>
            <p className="text-[10px] font-bold text-blue-700/80">Above Maximum</p>
          </div>

          {/* Card 5: Pending Reorders */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-slate-400 text-[10px] font-black uppercase tracking-wider">
              <span>Pending PO Drafts</span>
              <ShoppingCart size={15} className="text-amber-400" />
            </div>
            <div className="text-2xl font-black text-amber-400 font-mono">{summary.pendingReordersCount}</div>
            <p className="text-[10px] font-bold text-slate-400">Ready for PO Approval</p>
          </div>

          {/* Card 6: Today's Reorders */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-emerald-700 text-[10px] font-black uppercase tracking-wider">
              <span>Today's Orders</span>
              <Truck size={15} className="text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-950 font-mono">{summary.todayReordersCount}</div>
            <p className="text-[10px] font-bold text-emerald-700/80">POs Created Today</p>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-800 flex items-start gap-4 shadow-xs animate-in fade-in">
            <AlertCircle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-extrabold text-sm text-rose-900">Low Stock Alerts Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchAlerts}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-xs transition-colors"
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
                placeholder="Search Product Name, SKU, Barcode, Brand..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Warehouse Filter */}
            <select
              value={filterWarehouse}
              onChange={(e) => { setFilterWarehouse(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
            >
              <option value="All">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.name}>{w.name}</option>
              ))}
            </select>

            {/* Supplier Filter */}
            <select
              value={filterSupplier}
              onChange={(e) => { setFilterSupplier(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
            >
              <option value="All">All Preferred Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.name}>{s.name}</option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
            >
              <option value="All">All Stock Statuses</option>
              <option value="Out of Stock">Out of Stock (= 0)</option>
              <option value="Critical Stock">Critical Stock (&le; Min)</option>
              <option value="Low Stock">Low Stock (&le; Reorder)</option>
              <option value="Overstock">Overstock (&gt; Max)</option>
              <option value="In Stock">In Stock (&gt; Reorder)</option>
            </select>
          </div>
        </div>

        {/* Loading Skeletons */}
        {loading && products.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* Alerts Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Product & SKU</th>
                    <th className="py-3.5 px-4">Warehouse</th>
                    <th className="py-3.5 px-4 text-center">Current Stock</th>
                    <th className="py-3.5 px-4 text-center">Min / Reorder / Max</th>
                    <th className="py-3.5 px-4">Preferred Supplier</th>
                    <th className="py-3.5 px-4 text-center">Rec. Reorder Qty</th>
                    <th className="py-3.5 px-4 text-center">Stock Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Product Name */}
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs">{p.name}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          SKU: {p.sku} | Barcode: {p.barcode}
                        </div>
                      </td>

                      {/* Warehouse */}
                      <td className="py-3 px-4 font-semibold text-slate-700">
                        {p.warehouseName}
                      </td>

                      {/* Current Stock */}
                      <td className="py-3 px-4 text-center">
                        <span className={`font-mono font-black text-xs px-2.5 py-1 rounded-lg ${
                          p.currentStock === 0 ? "bg-rose-900 text-white" :
                          p.currentStock <= p.minStock ? "bg-rose-100 text-rose-800 border border-rose-200" :
                          p.currentStock <= p.reorderLevel ? "bg-amber-100 text-amber-900 border border-amber-200" :
                          "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        }`}>
                          {p.currentStock} units
                        </span>
                      </td>

                      {/* Thresholds */}
                      <td className="py-3 px-4 text-center font-mono text-[11px] text-slate-600">
                        <span className="text-rose-600 font-bold">{p.minStock}</span> /{" "}
                        <span className="text-amber-600 font-extrabold">{p.reorderLevel}</span> /{" "}
                        <span className="text-slate-800">{p.maximumStock}</span>
                      </td>

                      {/* Supplier */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 text-[11px]">{p.preferredSupplierName}</div>
                        <div className="text-[9px] text-slate-400 font-semibold">Lead Time: {p.leadTimeDays} days</div>
                      </td>

                      {/* Rec Reorder Qty */}
                      <td className="py-3 px-4 text-center font-mono font-black text-slate-900">
                        {p.recommendedReorderQuantity}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${getStatusBadge(p.stockStatus)}`}>
                          {p.stockStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenForecast(p)}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="Forecast & Usage Stats"
                          >
                            <Eye size={15} />
                          </button>

                          <CanDo permission="purchases.create">
                            <button
                              onClick={() => handleGenerateSinglePO(p)}
                              className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-black rounded-lg transition-all shadow-xs cursor-pointer flex items-center gap-1"
                            >
                              <Plus size={12} /> Generate PO Draft
                            </button>
                          </CanDo>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {products.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <CheckCircle2 size={36} className="mx-auto mb-2 text-emerald-500" />
                        <p className="text-xs font-semibold">All inventory levels are optimal! No stock alerts match current filters.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {products.length} of {totalCount} inventory products</span>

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
                  disabled={products.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── FORECAST MODAL ─────────────────────────────────────────── */}
        {activeModal === "forecast" && selectedProduct && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-100 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <div>
                  <span className="font-mono font-bold text-xs text-amber-600">SKU: {selectedProduct.sku}</span>
                  <h3 className="font-black text-slate-900 text-lg">{selectedProduct.name}</h3>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {forecastData && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Avg Daily Sales</span>
                    <span className="font-mono font-black text-base text-slate-900">{forecastData.averageDailySales} units/day</span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Weekly Usage</span>
                    <span className="font-mono font-black text-base text-slate-900">{forecastData.weeklyUsage} units</span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Est. Days Remaining</span>
                    <span className="font-mono font-black text-base text-amber-600">{forecastData.estimatedDaysRemaining} days</span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200">
                    <span className="block text-[10px] font-bold uppercase text-slate-400">Suggested Order Date</span>
                    <span className="font-mono font-black text-xs text-emerald-700">{forecastData.suggestedReorderDate || "Immediate"}</span>
                  </div>
                </div>
              )}

              <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200 space-y-1 text-xs text-amber-900">
                <p className="font-extrabold flex items-center gap-1.5">
                  <Sparkles size={14} className="text-amber-600" />
                  <span>Replenishment Recommendation</span>
                </p>
                <p className="text-[11px]">
                  Based on lead time ({selectedProduct.leadTimeDays} days) and economic order quantity ({selectedProduct.economicOrderQuantity} units),
                  reordering <strong className="font-mono font-black">{selectedProduct.recommendedReorderQuantity} units</strong> from supplier <strong>{selectedProduct.preferredSupplierName}</strong> is recommended.
                </p>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                  Close Window
                </button>
                <CanDo permission="purchases.create">
                  <button onClick={() => handleGenerateSinglePO(selectedProduct)} className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer">
                    Generate PO Draft Now
                  </button>
                </CanDo>
              </div>
            </div>
          </div>
        )}

        {/* ── SINGLE REORDER MODAL ─────────────────────────────────────────── */}
        {activeModal === "singleReorder" && selectedProduct && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base">Generate Purchase Order Draft</h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Product</label>
                  <input type="text" disabled value={selectedProduct.name} className="w-full px-3 py-2 bg-slate-100 border rounded-xl font-bold text-slate-800" />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Preferred Supplier</label>
                  <input type="text" disabled value={selectedProduct.preferredSupplierName} className="w-full px-3 py-2 bg-slate-100 border rounded-xl font-bold text-slate-800" />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reorder Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    value={reorderQtyInput}
                    onChange={(e) => setReorderQtyInput(parseInt(e.target.value, 10) || 1)}
                    className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl font-mono font-black text-sm text-amber-700 focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                  Cancel
                </button>
                <button onClick={submitSinglePO} className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer">
                  Confirm PO Draft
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
