"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  PieChart,
  Calendar,
  Download,
  Printer,
  RefreshCw,
  Search,
  Filter,
  Layers,
  Boxes,
  Building2,
  AlertTriangle,
  Clock,
  Clock3,
  CheckCircle2,
  X,
  Plus,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Mail,
  DollarSign,
  AlertCircle,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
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

interface DashboardCards {
  totalProducts: number;
  totalInventoryValue: number;
  totalWarehouses: number;
  lowStockProducts: number;
  criticalStock: number;
  outOfStock: number;
  overstock: number;
  expiringSoon: number;
  expiredProducts: number;
  inventoryTurnover: number;
  averageStockValue: number;
  averageDailySales: number;
  slowMovingItems: number;
  fastMovingItems: number;
  deadStock: number;
  pendingTransfers: number;
  pendingPurchaseOrders: number;
}

interface CategoryBreakdown {
  category: string;
  productCount: number;
  totalValue: number;
}

interface ScheduledReportItem {
  id: string;
  reportName: string;
  reportType: string;
  frequency: string;
  format: string;
  recipients: string;
  nextRunAt: string;
  status: string;
}

export default function InventoryAnalyticsPage() {
  return (
    <PermissionGuard permission="reports.view">
      <InventoryAnalyticsContent />
    </PermissionGuard>
  );
}

function InventoryAnalyticsContent() {
  const [activeTab, setActiveTab] = useState<"summary" | "valuation" | "movement" | "aging" | "scheduled">("summary");
  
  const [dashboardCards, setDashboardCards] = useState<DashboardCards>({
    totalProducts: 0,
    totalInventoryValue: 0,
    totalWarehouses: 0,
    lowStockProducts: 0,
    criticalStock: 0,
    outOfStock: 0,
    overstock: 0,
    expiringSoon: 0,
    expiredProducts: 0,
    inventoryTurnover: 0,
    averageStockValue: 0,
    averageDailySales: 0,
    slowMovingItems: 0,
    fastMovingItems: 0,
    deadStock: 0,
    pendingTransfers: 0,
    pendingPurchaseOrders: 0,
  });

  const [categoryBreakdown, setCategoryBreakdown] = useState<CategoryBreakdown[]>([]);
  const [reportData, setReportData] = useState<any[]>([]);
  const [scheduledList, setScheduledList] = useState<ScheduledReportItem[]>([]);
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dropdowns & Filters
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterWarehouse, setFilterWarehouse] = useState("All");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterSupplier, setFilterSupplier] = useState("All");

  // Modal State
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [schedName, setSchedName] = useState("");
  const [schedType, setSchedType] = useState("inventory_summary");
  const [schedFreq, setSchedFreq] = useState("Weekly");
  const [schedFormat, setSchedFormat] = useState("PDF");
  const [schedRecipients, setSchedRecipients] = useState("");

  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  // Load Dashboard & Reports
  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, whRes, catRes, supRes] = await Promise.all([
        fetch("/api/reports/dashboard"),
        fetch("/api/warehouses"),
        fetch("/api/categories"),
        fetch("/api/suppliers"),
      ]);

      if (!dashRes.ok) throw new Error("Failed to load dashboard metrics");
      const dData = await dashRes.json();
      setDashboardCards(dData.cards);
      setCategoryBreakdown(dData.categoryBreakdown || []);

      if (whRes.ok) {
        const w = await whRes.json();
        setWarehouses(Array.isArray(w) ? w : w.warehouses || []);
      }
      if (catRes.ok) {
        const c = await catRes.json();
        setCategories(Array.isArray(c) ? c : c.categories || []);
      }
      if (supRes.ok) {
        const s = await supRes.json();
        setSuppliers(Array.isArray(s) ? s : s.suppliers || []);
      }
    } catch (err: any) {
      console.error("Fetch Dashboard Error:", err);
      setError(err?.message || "Failed to load inventory analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchActiveTabReport = useCallback(async () => {
    if (activeTab === "scheduled") {
      try {
        const res = await fetch("/api/reports/schedule");
        if (res.ok) {
          const sData = await res.json();
          setScheduledList(Array.isArray(sData) ? sData : []);
        }
      } catch (err) {
        console.error("Failed to load scheduled reports", err);
      }
      return;
    }

    const params = new URLSearchParams();
    if (searchQuery) params.append("search", searchQuery);
    if (filterWarehouse !== "All") params.append("warehouseId", filterWarehouse);
    if (filterCategory !== "All") params.append("categoryId", filterCategory);
    if (filterSupplier !== "All") params.append("supplierId", filterSupplier);

    let endpoint = "/api/reports/inventory";
    if (activeTab === "valuation") endpoint = "/api/reports/value";
    if (activeTab === "movement") endpoint = "/api/reports/movement";
    if (activeTab === "aging") endpoint = "/api/reports/aging";

    try {
      const res = await fetch(`${endpoint}?${params}`);
      if (res.ok) {
        const data = await res.json();
        setReportData(data.data || []);
      }
    } catch (err) {
      console.error("Failed to load report data", err);
    }
  }, [activeTab, searchQuery, filterWarehouse, filterCategory, filterSupplier]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  useEffect(() => {
    fetchActiveTabReport();
  }, [fetchActiveTabReport]);

  const handleExport = async (format: "CSV" | "PDF") => {
    if (reportData.length === 0) return triggerToast("No report data available to export", "error");
    try {
      const res = await fetch("/api/reports/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportName: `Inventory_${activeTab.toUpperCase()}_Report`,
          format,
          data: reportData,
        }),
      });

      if (!res.ok) throw new Error("Failed to export report");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `BillMaster_${activeTab}_Report_${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      triggerToast(`Report exported as ${format} successfully!`, "success");
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim()) return triggerToast("Schedule name is required", "error");
    if (!schedRecipients.trim()) return triggerToast("Recipient emails are required", "error");

    try {
      const res = await fetch("/api/reports/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportName: schedName.trim(),
          reportType: schedType,
          frequency: schedFreq,
          format: schedFormat,
          recipients: schedRecipients.trim(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create scheduled report");
      }

      triggerToast("Report schedule created successfully!", "success");
      setScheduleModalOpen(false);
      setSchedName("");
      setSchedRecipients("");
      fetchActiveTabReport();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<><span>Inventory Reports & Business Analytics</span></>} subtitle="Real-time database analytics, financial valuation, stock movements, aging analysis, and automated report scheduling.">
          <button
              onClick={() => { fetchDashboardData(); fetchActiveTabReport(); }}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh Analytics</span>
            </button><button
              onClick={() => setScheduleModalOpen(true)}
              className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer"
            >
              <Mail size={14} />
              <span>Schedule Auto Report</span>
            </button><button
              onClick={() => handleExport("CSV")}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
            >
              <Download size={15} />
              <span>Export CSV</span>
            </button>
        </PageHeader>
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


        {/* 17 Executive Dashboard Cards Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {/* Total Products */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Total Products</span>
            <div className="text-xl font-black text-white font-mono">{dashboardCards.totalProducts}</div>
            <p className="text-[9px] text-slate-400 font-semibold">Active SKU Items</p>
          </div>

          {/* Total Inventory Value */}
          <div className="col-span-2 bg-emerald-950 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-300 tracking-wider">Total Inventory Valuation</span>
            <div className="text-xl font-black text-emerald-400 font-mono">{currencySymbol}{dashboardCards.totalInventoryValue.toFixed(2)}</div>
            <p className="text-[9px] text-emerald-200/80 font-semibold">Live Cost Valuation across Warehouses</p>
          </div>

          {/* Warehouses */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Warehouses</span>
            <div className="text-xl font-black text-slate-900 font-mono">{dashboardCards.totalWarehouses}</div>
            <p className="text-[9px] text-slate-500 font-semibold">Active Depots</p>
          </div>

          {/* Low Stock */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-amber-700 tracking-wider">Low Stock</span>
            <div className="text-xl font-black text-amber-950 font-mono">{dashboardCards.lowStockProducts}</div>
            <p className="text-[9px] text-amber-700/80 font-bold">At or below Reorder Level</p>
          </div>

          {/* Critical Stock */}
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-rose-700 tracking-wider">Critical Stock</span>
            <div className="text-xl font-black text-rose-950 font-mono">{dashboardCards.criticalStock}</div>
            <p className="text-[9px] text-rose-700/80 font-bold">At or below Min Stock</p>
          </div>

          {/* Out of Stock */}
          <div className="bg-rose-950 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-rose-300 tracking-wider">Out of Stock</span>
            <div className="text-xl font-black text-white font-mono">{dashboardCards.outOfStock}</div>
            <p className="text-[9px] text-rose-200 font-bold">Zero Units</p>
          </div>

          {/* Expiring Soon */}
          <div className="bg-amber-100 border border-amber-300 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-amber-900 tracking-wider">Near Expiry</span>
            <div className="text-xl font-black text-amber-950 font-mono">{dashboardCards.expiringSoon}</div>
            <p className="text-[9px] text-amber-800 font-bold">Within 30 Days</p>
          </div>

          {/* Expired Products */}
          <div className="bg-rose-600 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-rose-200 tracking-wider">Expired Products</span>
            <div className="text-xl font-black text-white font-mono">{dashboardCards.expiredProducts}</div>
            <p className="text-[9px] text-rose-100 font-bold">Immediate Disposal</p>
          </div>

          {/* Fast Moving Items */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-700 tracking-wider">Fast Moving</span>
            <div className="text-xl font-black text-emerald-950 font-mono">{dashboardCards.fastMovingItems}</div>
            <p className="text-[9px] text-emerald-700/80 font-bold">High Velocity</p>
          </div>

          {/* Slow Moving Items */}
          <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-600 tracking-wider">Slow Moving</span>
            <div className="text-xl font-black text-slate-900 font-mono">{dashboardCards.slowMovingItems}</div>
            <p className="text-[9px] text-slate-500 font-semibold">Low Velocity</p>
          </div>

          {/* Dead Stock */}
          <div className="bg-slate-800 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Dead Stock</span>
            <div className="text-xl font-black text-slate-100 font-mono">{dashboardCards.deadStock}</div>
            <p className="text-[9px] text-slate-400 font-semibold">Over 90 Days Zero Sales</p>
          </div>
        </div>

        {/* Report Category Navigation Tabs */}
        <div className="flex border-b border-slate-200 space-x-1 text-xs font-black">
          <button
            onClick={() => setActiveTab("summary")}
            className={`py-3 px-5 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === "summary" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Layers size={16} />
            <span>Inventory Summary</span>
          </button>

          <button
            onClick={() => setActiveTab("valuation")}
            className={`py-3 px-5 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === "valuation" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <DollarSign size={16} />
            <span>Financial Valuation</span>
          </button>

          <button
            onClick={() => setActiveTab("movement")}
            className={`py-3 px-5 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === "movement" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Activity size={16} />
            <span>Stock Movements Log</span>
          </button>

          <button
            onClick={() => setActiveTab("aging")}
            className={`py-3 px-5 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === "aging" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Clock3 size={16} />
            <span>Inventory Aging Buckets</span>
          </button>

          <button
            onClick={() => setActiveTab("scheduled")}
            className={`py-3 px-5 border-b-2 transition-colors cursor-pointer flex items-center gap-2 ${
              activeTab === "scheduled" ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          >
            <Mail size={16} />
            <span>Scheduled Auto Reports</span>
          </button>
        </div>

        {/* Global Filter Bar */}
        {activeTab !== "scheduled" && (
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div className="relative md:col-span-2">
                <Search className="absolute left-3 top-3 text-slate-400" size={16} />
                <input
                  type="text"
                  placeholder="Search Product, SKU, Barcode..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <select
                value={filterWarehouse}
                onChange={(e) => setFilterWarehouse(e.target.value)}
                className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <option value="All">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>

              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <option value="All">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Active Tab Data Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            {activeTab === "summary" && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Product Name & SKU</th>
                    <th className="py-3.5 px-4">Category & Warehouse</th>
                    <th className="py-3.5 px-4 text-center">Current Stock</th>
                    <th className="py-3.5 px-4 text-right">Purchase Price</th>
                    <th className="py-3.5 px-4 text-right">Selling Price</th>
                    <th className="py-3.5 px-4 text-right">Stock Cost Value</th>
                    <th className="py-3.5 px-4 text-right">Retail Value</th>
                    <th className="py-3.5 px-4 text-center">Stock Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {reportData.map((row: any) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-extrabold text-slate-900">
                        {row.name}
                        <div className="font-mono text-[10px] text-slate-400">SKU: {row.sku}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {row.category}
                        <div className="text-[10px] text-slate-400 font-semibold">{row.warehouse}</div>
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-bold">{row.currentStock}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-600">{currencySymbol}{row.purchasePrice.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono text-slate-600">{currencySymbol}{row.sellingPrice.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">{currencySymbol}{row.stockValue.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">{currencySymbol}{row.retailValue.toFixed(2)}</td>
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${
                          row.stockStatus === "In Stock" ? "bg-emerald-100 text-emerald-800 border-emerald-300" :
                          row.stockStatus === "Low Stock" ? "bg-amber-100 text-amber-900 border-amber-300" :
                          row.stockStatus === "Critical Stock" ? "bg-rose-100 text-rose-900 border-rose-300" :
                          "bg-rose-600 text-white"
                        }`}>
                          {row.stockStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "valuation" && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Product</th>
                    <th className="py-3.5 px-4">Valuation Method</th>
                    <th className="py-3.5 px-4 text-center">Current Stock</th>
                    <th className="py-3.5 px-4 text-right">Unit Cost</th>
                    <th className="py-3.5 px-4 text-right">Unit Price</th>
                    <th className="py-3.5 px-4 text-right">Purchase Value</th>
                    <th className="py-3.5 px-4 text-right">Retail Value</th>
                    <th className="py-3.5 px-4 text-right">Potential Gross Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {reportData.map((row: any) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-extrabold text-slate-900">{row.name}</td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-700">{row.valuationMethod}</td>
                      <td className="py-3 px-4 text-center font-mono font-bold">{row.currentStock}</td>
                      <td className="py-3 px-4 text-right font-mono">{currencySymbol}{row.unitCost.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono">{currencySymbol}{row.unitPrice.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">{currencySymbol}{row.purchaseValue.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-blue-700">{currencySymbol}{row.retailValue.toFixed(2)}</td>
                      <td className="py-3 px-4 text-right font-mono font-black text-emerald-600">{currencySymbol}{row.potentialMargin.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "movement" && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Transaction #</th>
                    <th className="py-3.5 px-4">Product & SKU</th>
                    <th className="py-3.5 px-4">Warehouse & User</th>
                    <th className="py-3.5 px-4 text-center">Movement Type</th>
                    <th className="py-3.5 px-4 text-center">Quantity</th>
                    <th className="py-3.5 px-4 text-center">Previous ➔ New Stock</th>
                    <th className="py-3.5 px-4 text-right">Total Movement Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {reportData.map((row: any) => (
                    <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">{row.transactionNo}</td>
                      <td className="py-3 px-4 font-extrabold text-slate-900">{row.productName}</td>
                      <td className="py-3 px-4 text-slate-700">{row.warehouseName} <span className="text-[10px] text-slate-400">({row.userName})</span></td>
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${
                          row.movementType.includes("Sale") || row.movementType.includes("Out") ? "bg-rose-100 text-rose-800 border-rose-200" :
                          "bg-emerald-100 text-emerald-800 border-emerald-200"
                        }`}>
                          {row.movementType}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center font-mono font-black">{row.quantity}</td>
                      <td className="py-3 px-4 text-center font-mono text-slate-600">{row.previousStock} ➔ <span className="font-bold text-slate-900">{row.newStock}</span></td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">{currencySymbol}{row.totalValue.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "scheduled" && (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Report Name</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Frequency</th>
                    <th className="py-3.5 px-4">Format</th>
                    <th className="py-3.5 px-4">Recipients</th>
                    <th className="py-3.5 px-4">Next Run Date</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {scheduledList.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-extrabold text-slate-900">{s.reportName}</td>
                      <td className="py-3 px-4 text-slate-700">{s.reportType}</td>
                      <td className="py-3 px-4 font-mono font-bold text-emerald-700">{s.frequency}</td>
                      <td className="py-3 px-4 font-mono">{s.format}</td>
                      <td className="py-3 px-4 text-slate-700">{s.recipients}</td>
                      <td className="py-3 px-4 font-mono text-slate-600">{new Date(s.nextRunAt).toLocaleString()}</td>
                      <td className="py-3 px-4 text-center">
                        <span className="bg-emerald-100 text-emerald-800 border border-emerald-300 font-bold px-2.5 py-1 rounded-full text-[10px]">
                          {s.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* SCHEDULE AUTO REPORT MODAL */}
        {scheduleModalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Mail size={18} className="text-emerald-600" />
                  <span>Schedule Automated Email Report</span>
                </h3>
                <button onClick={() => setScheduleModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleScheduleSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Schedule Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Weekly Executive Stock Summary"
                    value={schedName}
                    onChange={(e) => setSchedName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Report Category *</label>
                  <select
                    value={schedType}
                    onChange={(e) => setSchedType(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold cursor-pointer"
                  >
                    <option value="inventory_summary">Inventory Summary Report</option>
                    <option value="financial_valuation">Financial Inventory Valuation</option>
                    <option value="stock_movement">Stock Movements & Audit Log</option>
                    <option value="inventory_aging">Inventory Aging & Dead Stock Report</option>
                    <option value="reorder_replenishment">Reorder & Replenishment Alert</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Frequency *</label>
                    <select
                      value={schedFreq}
                      onChange={(e) => setSchedFreq(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Daily">Daily</option>
                      <option value="Weekly">Weekly</option>
                      <option value="Monthly">Monthly</option>
                      <option value="Quarterly">Quarterly</option>
                      <option value="Yearly">Yearly</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Format *</label>
                    <select
                      value={schedFormat}
                      onChange={(e) => setSchedFormat(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="PDF">PDF Document</option>
                      <option value="Excel">Excel Spreadsheet</option>
                      <option value="CSV">CSV Data File</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Recipient Email(s) *</label>
                  <input
                    type="text"
                    required
                    placeholder="manager@billmaster.com, exec@billmaster.com"
                    value={schedRecipients}
                    onChange={(e) => setSchedRecipients(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setScheduleModalOpen(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Save Report Schedule
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
