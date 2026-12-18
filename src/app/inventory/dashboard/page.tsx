"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  Package,
  CheckCircle2,
  FolderTree,
  Warehouse,
  Boxes,
  IndianRupee,
  AlertTriangle,
  PackageX,
  ArrowLeftRight,
  SlidersHorizontal,
  RefreshCw,
  Clock,
  User,
  Building2,
  TrendingUp,
  Activity,
  AlertCircle,
  FileText,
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

interface InventoryDashboardData {
  stats: {
    totalProducts: number;
    activeProducts: number;
    totalCategories: number;
    totalWarehouses: number;
    totalInventoryQuantity: number;
    totalInventoryValue: number;
    lowStockProducts: number;
    outOfStockProducts: number;
    pendingTransfers: number;
    pendingStockAdjustments: number;
  };
  recentActivity: {
    movements: ActivityItem[];
    adjustments: ActivityItem[];
    transfers: ActivityItem[];
  };
}

interface ActivityItem {
  id: string;
  user: string;
  date: string;
  warehouse: string;
  product: string;
  quantity: number;
  action: string;
  status: string;
  notes?: string;
}

export default function InventoryDashboardPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <InventoryDashboardContent />
    </PermissionGuard>
  );
}

function InventoryDashboardContent() {
  const [data, setData] = useState<InventoryDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeActivityTab, setActiveActivityTab] = useState<"movements" | "adjustments" | "transfers">("movements");
  const [lastRefreshed, setLastRefreshed] = useState<string>("");

  const currencySymbol = getCurrencySymbol();

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/inventory");
      if (!res.ok) {
        if (res.status === 403) {
          throw new Error("Access Denied: You do not have permission to view Inventory Dashboard.");
        }
        throw new Error(`Failed to load inventory dashboard (HTTP ${res.status})`);
      }
      const json = await res.json();
      setData(json);
      setLastRefreshed(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }));
    } catch (err: any) {
      console.error("Inventory Dashboard Fetch Error:", err);
      setError(err?.message || "Failed to load dashboard metrics");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Inventory Dashboard</>} subtitle="Live database-driven stock valuation, status counts, and warehouse movement audit logs.">
          {lastRefreshed && (
              <span className="text-[11px] font-semibold text-slate-400">
                Updated: {lastRefreshed}
              </span>
            )}<button
              onClick={fetchDashboardData}
              disabled={loading}
              className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-sm cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-400" : ""} />
              <span>{loading ? "Refreshing..." : "Refresh Stats"}</span>
            </button>
        </PageHeader>
        <div className="bm-page-body">
        

        {/* Error Alert State */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-800 flex items-start gap-4 shadow-sm animate-in fade-in duration-200">
            <AlertCircle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-extrabold text-sm text-rose-900">Dashboard Loading Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchDashboardData}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeletons */}
        {loading && !data && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 animate-pulse">
                <div className="w-8 h-8 rounded-xl bg-slate-200" />
                <div className="h-3 w-20 bg-slate-200 rounded-md" />
                <div className="h-6 w-16 bg-slate-200 rounded-md" />
              </div>
            ))}
          </div>
        )}

        {/* 10 Dashboard Cards */}
        {data && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
            
            {/* Card 1: Total Products */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Total Products</span>
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  <Package size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">{data.stats.totalProducts}</p>
                <span className="text-[10px] font-semibold text-slate-400">All registered items</span>
              </div>
            </div>

            {/* Card 2: Active Products */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Active Products</span>
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
                  <CheckCircle2 size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">{data.stats.activeProducts}</p>
                <span className="text-[10px] font-semibold text-emerald-600">Available for POS sale</span>
              </div>
            </div>

            {/* Card 3: Total Categories */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Total Categories</span>
                <div className="w-9 h-9 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
                  <FolderTree size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">{data.stats.totalCategories}</p>
                <span className="text-[10px] font-semibold text-slate-400">Product classifications</span>
              </div>
            </div>

            {/* Card 4: Total Warehouses */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Total Warehouses</span>
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <Building2 size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">{data.stats.totalWarehouses}</p>
                <span className="text-[10px] font-semibold text-slate-400">Active storage locations</span>
              </div>
            </div>

            {/* Card 5: Total Inventory Quantity */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Total Stock Qty</span>
                <div className="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center font-bold">
                  <Boxes size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">{data.stats.totalInventoryQuantity.toLocaleString("en-IN")}</p>
                <span className="text-[10px] font-semibold text-slate-400">Units across all warehouses</span>
              </div>
            </div>

            {/* Card 6: Total Inventory Value */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow bg-gradient-to-br from-white to-emerald-50/30">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Total Stock Value</span>
                <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center font-bold shadow-md shadow-emerald-500/20">
                  <IndianRupee size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">
                  {currencySymbol}{data.stats.totalInventoryValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                <span className="text-[10px] font-semibold text-emerald-700">SUM(stock × purchasePrice)</span>
              </div>
            </div>

            {/* Card 7: Low Stock Products */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Low Stock Warning</span>
                <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                  <AlertTriangle size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-amber-600">{data.stats.lowStockProducts}</p>
                <span className="text-[10px] font-semibold text-amber-700">Stock ≤ minStock limit</span>
              </div>
            </div>

            {/* Card 8: Out of Stock Products */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Out of Stock</span>
                <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
                  <PackageX size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-rose-600">{data.stats.outOfStockProducts}</p>
                <span className="text-[10px] font-semibold text-rose-700">Stock == 0 units</span>
              </div>
            </div>

            {/* Card 9: Pending Transfers */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Pending Transfers</span>
                <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
                  <ArrowLeftRight size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-purple-700">{data.stats.pendingTransfers}</p>
                <span className="text-[10px] font-semibold text-slate-400">Inter-warehouse movements</span>
              </div>
            </div>

            {/* Card 10: Pending Stock Adjustments */}
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Pending Adjustments</span>
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
                  <SlidersHorizontal size={18} />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-2xl font-black text-slate-900">{data.stats.pendingStockAdjustments}</p>
                <span className="text-[10px] font-semibold text-slate-400">Manual stock verifications</span>
              </div>
            </div>

          </div>
        )}

        {/* Activity Feed Section */}
        {data && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-4 p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Activity size={18} className="text-emerald-500" />
                  <span>Recent Inventory Audit Activities</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Last 10 stock movements, inventory adjustments, and warehouse transfers.
                </p>
              </div>

              {/* Sub-tab switcher */}
              <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                <button
                  onClick={() => setActiveActivityTab("movements")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeActivityTab === "movements"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  All Movements ({data.recentActivity.movements.length})
                </button>
                <button
                  onClick={() => setActiveActivityTab("adjustments")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeActivityTab === "adjustments"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Adjustments ({data.recentActivity.adjustments.length})
                </button>
                <button
                  onClick={() => setActiveActivityTab("transfers")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    activeActivityTab === "transfers"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Transfers ({data.recentActivity.transfers.length})
                </button>
              </div>
            </div>

            {/* Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3 px-4">User</th>
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">Warehouse</th>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4 text-center">Quantity</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {data.recentActivity[activeActivityTab].map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-bold text-[10px]">
                            <User size={12} />
                          </div>
                          <span className="font-extrabold text-slate-900">{item.user}</span>
                        </div>
                      </td>

                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {new Date(item.date).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: true,
                        })}
                      </td>

                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {item.warehouse}
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-900">
                        {item.product}
                      </td>

                      <td className="py-3 px-4 text-center">
                        <span className={`font-mono font-extrabold text-xs px-2 py-0.5 rounded-md ${
                          item.quantity > 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                        }`}>
                          {item.quantity > 0 ? `+${item.quantity}` : item.quantity}
                        </span>
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-700">
                        {item.action}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2.5 py-0.5 rounded-full border border-emerald-200">
                          {item.status}
                        </span>
                      </td>
                    </tr>
                  ))}

                  {data.recentActivity[activeActivityTab].length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        <FileText className="mx-auto mb-2 text-slate-300" size={32} />
                        <p className="text-xs font-semibold">No recent activity records found in database.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
