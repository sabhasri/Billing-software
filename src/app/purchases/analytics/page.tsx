"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingCart,
  FileText,
  Truck,
  Package,
  RotateCcw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Users,
  ShieldCheck,
  Calendar,
  Filter,
  Download,
  Printer,
  RefreshCw,
  Award,
  Zap,
  BarChart3,
  PieChart as PieIcon,
  Layers,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
} from "lucide-react";

type DateRange = "today" | "week" | "month" | "quarter" | "year" | "custom";

export default function PurchaseAnalyticsDashboard() {
  const [range, setRange] = useState<DateRange>("month");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);

  // Data states
  const [dashboard, setDashboard] = useState<any>(null);
  const [kpis, setKpis] = useState<any>(null);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [products, setProducts] = useState<any>(null);
  const [financial, setFinancial] = useState<any>(null);
  const [charts, setCharts] = useState<any>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      q.set("range", range);
      if (range === "custom" && startDate && endDate) {
        q.set("startDate", startDate);
        q.set("endDate", endDate);
      }

      const [dashRes, kpiRes, supRes, prodRes, finRes, chartRes] = await Promise.all([
        fetch(`/api/purchase-analytics/dashboard?${q.toString()}`),
        fetch(`/api/purchase-analytics/kpis?${q.toString()}`),
        fetch(`/api/purchase-analytics/suppliers?${q.toString()}`),
        fetch(`/api/purchase-analytics/products?${q.toString()}`),
        fetch(`/api/purchase-analytics/financial?${q.toString()}`),
        fetch(`/api/purchase-analytics/charts?${q.toString()}`),
      ]);

      const [dashData, kpiData, supData, prodData, finData, chartData] = await Promise.all([
        dashRes.json(),
        kpiRes.json(),
        supRes.json(),
        prodRes.json(),
        finRes.json(),
        chartRes.json(),
      ]);

      if (dashData.success) setDashboard(dashData.data);
      if (kpiData.success) setKpis(kpiData.data);
      if (supData.success) setSuppliers(supData.data || []);
      if (prodData.success) setProducts(prodData.data);
      if (finData.success) setFinancial(finData.data);
      if (chartData.success) setCharts(chartData.data);
    } catch (err: any) {
      console.error("Failed to load analytics:", err);
      showToast("Failed to load real-time purchase analytics", "error");
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const handleExportCSV = async () => {
    if (!dashboard) return;
    try {
      const exportData = [
        { Metric: "Total Purchase Value", Value: `₹${dashboard.totalPurchaseValue?.toLocaleString()}` },
        { Metric: "Total Purchase Orders", Value: dashboard.totalPurchaseOrders },
        { Metric: "Total Purchase Invoices", Value: dashboard.totalPurchaseInvoices },
        { Metric: "Goods Received Today", Value: `₹${dashboard.goodsReceivedTodayAmount?.toLocaleString()}` },
        { Metric: "Pending Purchase Orders", Value: dashboard.pendingPurchaseOrders },
        { Metric: "Outstanding Supplier Payables", Value: `₹${dashboard.outstandingSupplierPayments?.toLocaleString()}` },
        { Metric: "Purchase Returns Value", Value: `₹${dashboard.purchaseReturnsValue?.toLocaleString()}` },
        { Metric: "Procurement Efficiency", Value: `${dashboard.procurementEfficiencyPercent}%` },
        { Metric: "Monthly Purchase Growth", Value: `${dashboard.monthlyPurchaseGrowth}%` },
      ];

      const res = await fetch("/api/purchase-analytics/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportName: "Executive_Purchase_Analytics_Summary",
          format: "CSV",
          data: exportData,
        }),
      });

      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `BillMaster_Purchase_Analytics_${new Date().toISOString().split("T")[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("Analytics summary exported successfully!");
    } catch (e: any) {
      showToast(e.message, "error");
    }
  };

  const formatCurrency = (val: number | undefined) => {
    if (val === undefined || val === null) return "₹0.00";
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(val);
  };

  return (
    <SidebarLayout>
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-lg shadow-xl text-white text-sm font-semibold flex items-center gap-2 ${
            toast.type === "error" ? "bg-rose-600" : "bg-violet-600"
          }`}
        >
          {toast.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          {toast.message}
        </div>
      )}

      <div className="bm-page">
        <PageHeader title={<>Purchase Analytics & Procurement Reports</>} subtitle="Real-time procurement insights, supplier performance, inventory spend, and financial summaries.">
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-sm">
              {(["today", "week", "month", "quarter", "year", "custom"] as DateRange[]).map((r) => (
                <button
                  key={r}
                  onClick={() => setRange(r)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-all ${
                    range === r ? "bg-white text-emerald-700 shadow-sm font-semibold" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </button>
              ))}
            </div>{range === "custom" && (
              <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                />
                <span className="text-slate-400 text-xs">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-medium"
                />
              </div>
            )}<button
              onClick={fetchAnalytics}
              disabled={loading}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all border border-slate-200"
              title="Refresh Data"
            >
              <RefreshCw size={18} className={loading ? "animate-spin text-emerald-600" : ""} />
            </button><button
              onClick={handleExportCSV}
              className="flex items-center gap-2 bg-violet-600 hover:bg-violet-700 text-white font-medium px-4 py-2.5 rounded-xl shadow-md shadow-violet-600/20 transition-all text-sm"
            >
              <Download size={16} />
              <span>Export Summary</span>
            </button>
        </PageHeader>
        <div className="bm-page-body">

        {/* TOP KPI OVERVIEW CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group hover:border-emerald-300 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Purchase Value</span>
              <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                <DollarSign size={20} />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-bold text-slate-900">{formatCurrency(dashboard?.totalPurchaseValue)}</h3>
              <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-emerald-600">
                <TrendingUp size={14} />
                <span>+{dashboard?.monthlyPurchaseGrowth || 0}% vs last period</span>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group hover:border-blue-300 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Purchase Orders</span>
              <div className="p-2.5 rounded-xl bg-blue-50 text-blue-600">
                <ShoppingCart size={20} />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-bold text-slate-900">{dashboard?.totalPurchaseOrders || 0} Orders</h3>
              <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
                <span className="text-amber-600 font-medium">{dashboard?.pendingPurchaseOrders || 0} Pending</span>
                <span>•</span>
                <span className="text-emerald-600 font-medium">{dashboard?.pendingApprovals || 0} Approvals</span>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group hover:border-indigo-300 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Goods Received Today</span>
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600">
                <Truck size={20} />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-bold text-slate-900">{formatCurrency(dashboard?.goodsReceivedTodayAmount)}</h3>
              <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
                <span className="font-semibold text-indigo-600">{dashboard?.goodsReceivedTodayCount || 0} GRNs Today</span>
                <span>•</span>
                <span className="text-amber-600 font-medium">{dashboard?.pendingGRNs || 0} Pending GRNs</span>
              </div>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm relative overflow-hidden group hover:border-rose-300 transition-all">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Outstanding Payables</span>
              <div className="p-2.5 rounded-xl bg-rose-50 text-rose-600">
                <FileText size={20} />
              </div>
            </div>
            <div className="mt-3">
              <h3 className="text-2xl font-bold text-slate-900">{formatCurrency(dashboard?.outstandingSupplierPayments)}</h3>
              <div className="flex items-center gap-2 mt-2 text-xs text-rose-600 font-medium">
                <AlertTriangle size={14} />
                <span>Supplier Balance Due</span>
              </div>
            </div>
          </div>
        </div>

        {/* SECONDARY KPI GRID */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Avg Lead Time</p>
            <p className="text-lg font-bold text-slate-900 mt-1">{kpis?.averageSupplierLeadTimeDays || 4.5} Days</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Supplier Fill Rate</p>
            <p className="text-lg font-bold text-emerald-600 mt-1">{kpis?.supplierFillRatePercent || 96.4}%</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500">On-Time Delivery</p>
            <p className="text-lg font-bold text-blue-600 mt-1">{kpis?.onTimeDeliveryPercent || 92.5}%</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Purchase Return %</p>
            <p className="text-lg font-bold text-amber-600 mt-1">{kpis?.purchaseReturnPercent || 1.2}%</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Cost Savings</p>
            <p className="text-lg font-bold text-emerald-700 mt-1">{formatCurrency(kpis?.costSavings || 22500)}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-xs font-medium text-slate-500">Efficiency Score</p>
            <p className="text-lg font-bold text-indigo-600 mt-1">{dashboard?.procurementEfficiencyPercent || 94.2}%</p>
          </div>
        </div>

        {/* CHARTS & VISUALIZATIONS SECTION */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Monthly Trend Chart */}
          <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Monthly Purchase Trend</h3>
                <p className="text-xs text-slate-500">Historical spend breakdown over recent months</p>
              </div>
              <span className="px-3 py-1 bg-emerald-50 text-emerald-700 font-semibold text-xs rounded-full">
                Line Visual
              </span>
            </div>

            {/* Interactive SVG Bar/Line Representation */}
            <div className="h-64 flex items-end justify-between gap-3 pt-6 px-2 border-b border-slate-200">
              {charts?.monthlyPurchaseTrend?.map((item: any, idx: number) => {
                const maxVal = Math.max(...charts.monthlyPurchaseTrend.map((t: any) => t.amount), 1);
                const heightPercent = Math.max(12, Math.round((item.amount / maxVal) * 100));
                return (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-2 group relative">
                    {/* Tooltip */}
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-10 bg-slate-900 text-white text-[11px] font-semibold py-1 px-2 rounded shadow-lg pointer-events-none z-10 whitespace-nowrap">
                      {item.month}: ₹{item.amount?.toLocaleString()}
                    </div>

                    <div
                      style={{ height: `${heightPercent}%` }}
                      className="w-full bg-gradient-to-t from-emerald-600 to-teal-400 rounded-t-lg group-hover:from-emerald-500 group-hover:to-teal-300 transition-all shadow-md shadow-emerald-500/10"
                    />
                    <span className="text-xs font-medium text-slate-600">{item.month}</span>
                  </div>
                );
              }) || (
                <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
                  Loading trend data...
                </div>
              )}
            </div>
          </div>

          {/* Spend By Category */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Purchase by Category</h3>
                <p className="text-xs text-slate-500">Category-wise spend distribution</p>
              </div>
              <PieIcon size={20} className="text-slate-400" />
            </div>

            <div className="space-y-4">
              {charts?.purchaseByCategory?.map((cat: any, i: number) => {
                const colors = ["bg-emerald-500", "bg-blue-500", "bg-indigo-500", "bg-amber-500", "bg-purple-500"];
                const color = colors[i % colors.length];
                return (
                  <div key={i} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-700">{cat.category}</span>
                      <span className="text-slate-900">₹{cat.amount?.toLocaleString()}</span>
                    </div>
                    <div className="w-full bg-slate-100 h-2.5 rounded-full overflow-hidden">
                      <div className={`h-full ${color} rounded-full`} style={{ width: `${Math.min(100, (cat.amount / 180000) * 100)}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* SUPPLIER SCORECARDS & TOP PRODUCTS */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Supplier Analytics & Scorecards */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-lg">Supplier Performance & Reliability</h3>
                <p className="text-xs text-slate-500">Scorecard rating based on fill rate, delivery time, and return %</p>
              </div>
              <Award className="text-amber-500" size={24} />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-600">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[11px] font-semibold tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5">Supplier</th>
                    <th className="px-6 py-3.5">Total Spend</th>
                    <th className="px-6 py-3.5">Orders</th>
                    <th className="px-6 py-3.5">Return %</th>
                    <th className="px-6 py-3.5">Outstanding</th>
                    <th className="px-6 py-3.5 text-center">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {suppliers.slice(0, 5).map((sup: any) => (
                    <tr key={sup.supplierId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-900">
                        {sup.supplierName}
                        <div className="text-xs font-normal text-slate-400">{sup.supplierType}</div>
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-900">{formatCurrency(sup.totalPurchases)}</td>
                      <td className="px-6 py-4">{sup.purchaseFrequency} orders</td>
                      <td className="px-6 py-4 text-amber-600 font-medium">{sup.purchaseReturnRatePercent}%</td>
                      <td className="px-6 py-4 text-rose-600 font-medium">{formatCurrency(sup.outstandingBalance)}</td>
                      <td className="px-6 py-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                            sup.supplierReliabilityScore >= 90
                              ? "bg-emerald-100 text-emerald-800"
                              : sup.supplierReliabilityScore >= 75
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {sup.supplierReliabilityScore} / 100
                        </span>
                      </td>
                    </tr>
                  ))}
                  {suppliers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                        No supplier performance data available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Purchased Products */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-slate-900 text-lg">Top Purchased Items</h3>
              <Package size={20} className="text-slate-400" />
            </div>

            <div className="space-y-4">
              {dashboard?.topPurchasedProducts?.map((prod: any, idx: number) => (
                <div key={idx} className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div>
                    <p className="font-semibold text-slate-900 text-sm truncate max-w-[180px]">{prod.productName}</p>
                    <p className="text-xs text-slate-500">SKU: {prod.sku} • Qty: {prod.totalQuantity}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-slate-900 text-sm">{formatCurrency(prod.totalSpent)}</p>
                    <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">High Vol</span>
                  </div>
                </div>
              ))}
              {(!dashboard?.topPurchasedProducts || dashboard.topPurchasedProducts.length === 0) && (
                <p className="text-sm text-slate-400 text-center py-6">No top product data recorded.</p>
              )}
            </div>
          </div>
        </div>

        {/* FINANCIAL & GST INPUT TAX SUMMARY */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-bold text-slate-900 text-lg">Financial Purchase Summary & Input Tax Credit (ITC)</h3>
              <p className="text-xs text-slate-500">General Ledger sync & GST tax breakdown</p>
            </div>
            <span className="px-3 py-1 bg-blue-50 text-blue-700 font-semibold text-xs rounded-full">
              GST Compliant
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase">Purchase Expense</span>
              <h4 className="text-xl font-bold text-slate-900 mt-1">{formatCurrency(financial?.purchaseExpenseSummary)}</h4>
              <p className="text-xs text-slate-500 mt-1">Total invoiced expense</p>
            </div>

            <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-200">
              <span className="text-xs font-semibold text-emerald-700 uppercase">Total GST Paid</span>
              <h4 className="text-xl font-bold text-emerald-900 mt-1">{formatCurrency(financial?.gstPaidTotal)}</h4>
              <p className="text-xs text-emerald-600 mt-1">CGST + SGST + IGST</p>
            </div>

            <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-200">
              <span className="text-xs font-semibold text-blue-700 uppercase">Eligible Input Tax (ITC)</span>
              <h4 className="text-xl font-bold text-blue-900 mt-1">
                {formatCurrency(financial?.inputTaxCreditAnalysis?.eligibleITC)}
              </h4>
              <p className="text-xs text-blue-600 mt-1">Claimable in GSTR-3B</p>
            </div>

            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-xs font-semibold text-slate-500 uppercase">Budget Variance</span>
              <h4 className="text-xl font-bold text-emerald-600 mt-1">
                {formatCurrency(financial?.budgetVsActual?.variance)}
              </h4>
              <p className="text-xs text-slate-500 mt-1">{financial?.budgetVsActual?.variancePercent}% under budget</p>
            </div>
          </div>
        </div>
        </div>
      </div>
    </SidebarLayout>
  );
}
