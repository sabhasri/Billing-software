"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import PurchaseModuleTabs from "@/components/PurchaseModuleTabs";
import {
  ShoppingCart,
  Plus,
  Search,
  RefreshCw,
  FileText,
  Package,
  Truck,
  ClipboardList,
  RotateCcw,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
  DollarSign,
  X,
  ChevronDown,
  ChevronRight,
  BarChart3,
  Users,
  AlertTriangle,
  Send,
  Check,
  Ban,
  Eye,
} from "lucide-react";

type Tab = "dashboard" | "requests" | "orders" | "grn" | "invoices" | "returns" | "payables";

interface DashboardData {
  pendingPOs: number;
  pendingGRNs: number;
  totalPurchasesThisMonth: number;
  overdueBills: number;
  supplierOutstanding: number;
  purchaseReturnsCount: number;
  topSuppliers: { id: string; name: string; outstandingPayable: number }[];
  todayPurchasesAmount: number;
  todayPurchasesCount: number;
}

interface PurchaseRequest {
  id: string;
  prNumber: string;
  requestDate: string;
  department: string | null;
  priority: string;
  status: string;
  remarks: string | null;
  supplier: { name: string } | null;
  warehouse: { name: string };
  requestedBy: { name: string };
  _count: { items: number };
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  orderDate: string;
  status: string;
  total: number;
  supplier: { name: string; phone: string };
  warehouse: { name: string };
  _count: { items: number; grns: number };
}

interface GRN {
  id: string;
  grnNumber: string;
  receiptDate: string;
  status: string;
  supplier: { name: string };
  warehouse: { name: string };
  purchaseOrder: { poNumber: string } | null;
  _count: { items: number };
}

interface SupplierInvoice {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  status: string;
  total: number;
  amountDue: number;
  supplier: { name: string };
}

interface PurchaseReturn {
  id: string;
  returnNumber: string;
  returnDate: string;
  reason: string;
  status: string;
  total: number;
  supplier: { name: string };
  warehouse: { name: string };
}

interface SupplierPayable {
  id: string;
  billNumber: string;
  billDate: string;
  dueDate: string;
  billAmount: number;
  amountOutstanding: number;
  status: string;
  isOverdue: boolean;
  supplier: { name: string; phone: string };
}

const STATUS_COLORS: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-600",
  Submitted: "bg-blue-100 text-blue-700",
  Approved: "bg-emerald-100 text-emerald-700",
  Rejected: "bg-red-100 text-red-700",
  Cancelled: "bg-gray-100 text-gray-500",
  "Converted to PO": "bg-purple-100 text-purple-700",
  Sent: "bg-cyan-100 text-cyan-700",
  "Partially Received": "bg-amber-100 text-amber-700",
  Completed: "bg-green-100 text-green-700",
  Received: "bg-emerald-100 text-emerald-700",
  Open: "bg-blue-100 text-blue-700",
  "Partially Paid": "bg-amber-100 text-amber-700",
  Paid: "bg-green-100 text-green-700",
  Overdue: "bg-red-100 text-red-700",
  Pending: "bg-yellow-100 text-yellow-700",
  Normal: "bg-slate-100 text-slate-600",
  High: "bg-orange-100 text-orange-700",
  Urgent: "bg-red-100 text-red-700",
  Low: "bg-green-100 text-green-700",
};

function StatusBadge({ status }: { status: string }) {
  const cls = STATUS_COLORS[status] || "bg-gray-100 text-gray-600";
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${cls}`}>{status}</span>;
}

function StatCard({ icon: Icon, label, value, sub, color }: { icon: any; label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${color}`}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="text-xl font-bold text-gray-900">{value}</p>
        {sub && <p className="text-xs text-gray-400">{sub}</p>}
      </div>
    </div>
  );
}

export default function PurchasesPage() {
  const [activeTab, setActiveTab] = useState<Tab>("dashboard");
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [purchaseRequests, setPurchaseRequests] = useState<PurchaseRequest[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [grns, setGrns] = useState<GRN[]>([]);
  const [supplierInvoices, setSupplierInvoices] = useState<SupplierInvoice[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<PurchaseReturn[]>([]);
  const [payables, setPayables] = useState<SupplierPayable[]>([]);
  const [totalOutstanding, setTotalOutstanding] = useState(0);
  const [overdueCount, setOverdueCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fmt = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
  const fmtDate = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

  const fetchDashboard = useCallback(async () => {
    const res = await fetch("/api/dashboard/purchases?period=month");
    const json = await res.json();
    if (json.success) setDashboard(json.data);
  }, []);

  const fetchByTab = useCallback(async (tab: Tab) => {
    setLoading(true);
    try {
      if (tab === "dashboard") { await fetchDashboard(); return; }
      if (tab === "requests") {
        const res = await fetch(`/api/purchase-requests?search=${search}&status=${statusFilter}`);
        const json = await res.json();
        if (json.success) setPurchaseRequests(json.data || []);
      }
      if (tab === "orders") {
        const res = await fetch(`/api/purchase-orders?search=${search}&status=${statusFilter}`);
        const json = await res.json();
        if (json.success) setPurchaseOrders(json.data || []);
      }
      if (tab === "grn") {
        const res = await fetch(`/api/grn?search=${search}&status=${statusFilter}`);
        const json = await res.json();
        if (json.success) setGrns(json.data || []);
      }
      if (tab === "invoices") {
        const res = await fetch(`/api/supplier-invoices?search=${search}&status=${statusFilter}`);
        const json = await res.json();
        if (json.success) setSupplierInvoices(json.data || []);
      }
      if (tab === "returns") {
        const res = await fetch(`/api/purchase-returns?status=${statusFilter}`);
        const json = await res.json();
        if (json.success) setPurchaseReturns(json.data || []);
      }
      if (tab === "payables") {
        const res = await fetch(`/api/supplier-payables`);
        const json = await res.json();
        if (json.success) {
          setPayables(json.data || []);
          setTotalOutstanding(json.totalOutstanding || 0);
          setOverdueCount(json.overdueCount || 0);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [activeTab, search, statusFilter, fetchDashboard]);

  useEffect(() => { fetchDashboard(); }, [fetchDashboard]);

  useEffect(() => {
    fetchByTab(activeTab);
  }, [activeTab]);

  const handlePRAction = async (prId: string, action: string) => {
    setActionLoading(prId + action);
    try {
      const res = await fetch(`/api/purchase-requests/${prId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) fetchByTab("requests");
    } finally {
      setActionLoading(null);
    }
  };

  const handlePOAction = async (poId: string, action: string) => {
    setActionLoading(poId + action);
    try {
      const res = await fetch(`/api/purchase-orders/${poId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) fetchByTab("orders");
    } finally {
      setActionLoading(null);
    }
  };

  const tabs: { id: Tab; label: string; icon: any; count?: number }[] = [
    { id: "dashboard", label: "Dashboard", icon: BarChart3 },
    { id: "requests", label: "Purchase Requests", icon: ClipboardList, count: dashboard?.pendingPOs },
    { id: "orders", label: "Purchase Orders", icon: ShoppingCart },
    { id: "grn", label: "Goods Receipt (GRN)", icon: Truck, count: dashboard?.pendingGRNs },
    { id: "invoices", label: "Supplier Invoices", icon: FileText },
    { id: "returns", label: "Purchase Returns", icon: RotateCcw },
    { id: "payables", label: "Accounts Payable", icon: DollarSign, count: dashboard?.overdueBills },
  ];

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Purchase Management" subtitle="Enterprise Purchase, GRN &amp; Supplier Payables">
          <a
                href="/purchases/analytics"
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold text-[11.5px] transition-all shadow-sm"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Analytics & Reports
              </a>
              <button
                onClick={() => fetchByTab(activeTab)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-[11.5px] font-bold transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-violet-500" : ""}`} />
                Refresh
              </button>
        </PageHeader>
        <PurchaseModuleTabs />
        <div className="bm-page-body font-sans">
        {/* Header */}
        <div className="bg-white border-b border-slate-100 pb-2 sticky -top-3.5 z-20">
          {/* Tabs */}
          <div className="flex gap-1 overflow-x-auto scrollbar-hide">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-bold whitespace-nowrap transition-all ${
                  activeTab === tab.id
                    ? "bg-violet-600 text-white shadow-sm"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${activeTab === tab.id ? "bg-white/20 text-white" : "bg-rose-100 text-rose-600"}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          {/* ─── Dashboard ─────────────────────────────────────── */}
          {activeTab === "dashboard" && dashboard && (
            <div className="space-y-3">
              {/* Aggregate Stat Bar — headline metrics */}
              <div className="flex flex-wrap items-center gap-4 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-[11.5px] font-semibold text-slate-500">
                <span><b className="text-[14px] text-slate-900">{fmt(dashboard.todayPurchasesAmount)}</b> today&apos;s purchases</span>
                <span className="w-px h-4 bg-slate-200" />
                <span><b className="text-[14px] text-slate-900">{fmt(dashboard.totalPurchasesThisMonth)}</b> this month</span>
                <span className="w-px h-4 bg-slate-200" />
                <span className="text-violet-700"><b className="text-[14px]">{fmt(dashboard.supplierOutstanding)}</b> supplier outstanding</span>
                <span className="w-px h-4 bg-slate-200" />
                <span className="text-rose-600"><b className="text-[14px]">{dashboard.overdueBills}</b> overdue bills</span>
              </div>

              {/* Secondary Tile Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400">Pending POs</p>
                    <p className="text-[15px] font-extrabold text-slate-900">{dashboard.pendingPOs}</p>
                    <p className="text-[9px] font-semibold text-slate-300">Awaiting action</p>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400">Pending GRNs</p>
                    <p className="text-[15px] font-extrabold text-slate-900">{dashboard.pendingGRNs}</p>
                    <p className="text-[9px] font-semibold text-slate-300">To be received</p>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                    <RotateCcw className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400">Purchase Returns</p>
                    <p className="text-[15px] font-extrabold text-slate-900">{dashboard.purchaseReturnsCount}</p>
                    <p className="text-[9px] font-semibold text-slate-300">All time</p>
                  </div>
                </div>
                <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-lg bg-cyan-50 text-cyan-700 flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold text-slate-400">Top Suppliers</p>
                    <p className="text-[15px] font-extrabold text-slate-900">{dashboard.topSuppliers.length}</p>
                    <p className="text-[9px] font-semibold text-slate-300">Active this month</p>
                  </div>
                </div>
              </div>

              {/* Top Suppliers */}
              <div className="bg-white rounded-xl border border-slate-200 p-4">
                <h2 className="text-[13px] font-black text-slate-900 mb-3 flex items-center gap-2">
                  <Users className="w-4 h-4 text-violet-600" /> Top Suppliers by Outstanding
                </h2>
                <div>
                  {dashboard.topSuppliers.length === 0 ? (
                    <p className="text-[11.5px] text-slate-400 text-center py-4">No suppliers found.</p>
                  ) : (
                    dashboard.topSuppliers.map((s, i) => (
                      <div key={s.id} className="flex items-center gap-3 py-2 border-b border-slate-50 last:border-b-0">
                        <span className="w-5 h-5 rounded-md bg-violet-100 text-violet-700 text-[10px] font-extrabold flex items-center justify-center shrink-0">{i + 1}</span>
                        <span className="flex-1 text-[11.5px] font-semibold text-slate-800">{s.name}</span>
                        <span className="text-[11.5px] font-extrabold text-rose-600">{fmt(s.outstandingPayable)}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ─── Purchase Requests ──────────────────────────────── */}
          {activeTab === "requests" && (
            <div className="space-y-4">
              <div className="flex gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === "Enter" && fetchByTab("requests")}
                    placeholder="Search PR number, department…"
                    className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); fetchByTab("requests"); }}
                  className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  {["All","Draft","Submitted","Approved","Rejected","Cancelled","Converted to PO"].map(s => <option key={s}>{s}</option>)}
                </select>
              </div>

              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      {["PR Number","Date","Priority","Department","Warehouse","Requested By","Items","Status","Actions"].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {loading ? (
                      <tr><td colSpan={9} className="text-center py-12 text-gray-400">Loading…</td></tr>
                    ) : purchaseRequests.length === 0 ? (
                      <tr><td colSpan={9} className="text-center py-12 text-gray-400">No purchase requests found.</td></tr>
                    ) : purchaseRequests.map(pr => (
                      <tr key={pr.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-blue-600">{pr.prNumber}</td>
                        <td className="px-4 py-3 text-gray-600">{fmtDate(pr.requestDate)}</td>
                        <td className="px-4 py-3"><StatusBadge status={pr.priority} /></td>
                        <td className="px-4 py-3 text-gray-700">{pr.department || "—"}</td>
                        <td className="px-4 py-3 text-gray-600">{pr.warehouse.name}</td>
                        <td className="px-4 py-3 text-gray-600">{pr.requestedBy.name}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full text-xs font-semibold">{pr._count.items}</span>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={pr.status} /></td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            {pr.status === "Draft" && (
                              <button onClick={() => handlePRAction(pr.id, "submit")}
                                disabled={actionLoading === pr.id + "submit"}
                                className="p-1.5 rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200 transition-colors" title="Submit">
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {pr.status === "Submitted" && (
                              <>
                                <button onClick={() => handlePRAction(pr.id, "approve")}
                                  className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors" title="Approve">
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button onClick={() => handlePRAction(pr.id, "reject")}
                                  className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors" title="Reject">
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                            {(pr.status === "Draft" || pr.status === "Submitted") && (
                              <button onClick={() => handlePRAction(pr.id, "cancel")}
                                className="p-1.5 rounded-lg bg-gray-100 text-gray-600 hover:bg-gray-200 transition-colors" title="Cancel">
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ─── Purchase Orders ────────────────────────────────── */}
          {activeTab === "orders" && (
            <div className="space-y-4">
              <div className="flex gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                  <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === "Enter" && fetchByTab("orders")}
                    placeholder="Search PO number, supplier…"
                    className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); fetchByTab("orders"); }}
                  className="border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none">
                  {["All","Draft","Approved","Sent","Partially Received","Completed","Cancelled"].map(s => <option key={s}>{s}</option>)}
                </select>
              </div>

              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      {["PO Number","Date","Supplier","Warehouse","Items","GRNs","Total","Status","Actions"].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {loading ? (
                      <tr><td colSpan={9} className="text-center py-12 text-gray-400">Loading…</td></tr>
                    ) : purchaseOrders.length === 0 ? (
                      <tr><td colSpan={9} className="text-center py-12 text-gray-400">No purchase orders found.</td></tr>
                    ) : purchaseOrders.map(po => (
                      <tr key={po.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-indigo-600">{po.poNumber}</td>
                        <td className="px-4 py-3 text-gray-600">{fmtDate(po.orderDate)}</td>
                        <td className="px-4 py-3 font-medium text-gray-800">{po.supplier.name}</td>
                        <td className="px-4 py-3 text-gray-600">{po.warehouse.name}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full text-xs font-semibold">{po._count.items}</span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full text-xs font-semibold">{po._count.grns}</span>
                        </td>
                        <td className="px-4 py-3 font-bold text-gray-900">{fmt(Number(po.total))}</td>
                        <td className="px-4 py-3"><StatusBadge status={po.status} /></td>
                        <td className="px-4 py-3">
                          <div className="flex gap-1">
                            {po.status === "Draft" && (
                              <button onClick={() => handlePOAction(po.id, "approve")}
                                className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors" title="Approve">
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {po.status === "Approved" && (
                              <button onClick={() => handlePOAction(po.id, "send")}
                                className="p-1.5 rounded-lg bg-blue-100 text-blue-700 hover:bg-blue-200 transition-colors" title="Send to Supplier">
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {["Draft","Approved","Sent"].includes(po.status) && (
                              <button onClick={() => handlePOAction(po.id, "cancel")}
                                className="p-1.5 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors" title="Cancel">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ─── GRN ───────────────────────────────────────────── */}
          {activeTab === "grn" && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      {["GRN Number","Date","Supplier","Warehouse","Linked PO","Items","Status"].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {loading ? (
                      <tr><td colSpan={7} className="text-center py-12 text-gray-400">Loading…</td></tr>
                    ) : grns.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-12 text-gray-400">No GRNs found.</td></tr>
                    ) : grns.map(grn => (
                      <tr key={grn.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold text-purple-600">{grn.grnNumber}</td>
                        <td className="px-4 py-3 text-gray-600">{fmtDate(grn.receiptDate)}</td>
                        <td className="px-4 py-3 font-medium text-gray-800">{grn.supplier.name}</td>
                        <td className="px-4 py-3 text-gray-600">{grn.warehouse.name}</td>
                        <td className="px-4 py-3">
                          {grn.purchaseOrder ? (
                            <span className="font-mono text-xs bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded">{grn.purchaseOrder.poNumber}</span>
                          ) : <span className="text-gray-400">—</span>}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span className="bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full text-xs font-semibold">{grn._count.items}</span>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={grn.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ─── Supplier Invoices ──────────────────────────────── */}
          {activeTab === "invoices" && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    {["Invoice Number","Date","Supplier","Total","Amount Due","Status"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {loading ? (
                    <tr><td colSpan={6} className="text-center py-12 text-gray-400">Loading…</td></tr>
                  ) : supplierInvoices.length === 0 ? (
                    <tr><td colSpan={6} className="text-center py-12 text-gray-400">No supplier invoices found.</td></tr>
                  ) : supplierInvoices.map(si => (
                    <tr key={si.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-600">{si.invoiceNumber}</td>
                      <td className="px-4 py-3 text-gray-600">{fmtDate(si.invoiceDate)}</td>
                      <td className="px-4 py-3 font-medium text-gray-800">{si.supplier.name}</td>
                      <td className="px-4 py-3 font-bold text-gray-900">{fmt(Number(si.total))}</td>
                      <td className="px-4 py-3 font-bold text-red-600">{fmt(Number(si.amountDue))}</td>
                      <td className="px-4 py-3"><StatusBadge status={si.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ─── Purchase Returns ───────────────────────────────── */}
          {activeTab === "returns" && (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-100">
                  <tr>
                    {["Return Number","Date","Supplier","Warehouse","Reason","Total","Status"].map(h => (
                      <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {loading ? (
                    <tr><td colSpan={7} className="text-center py-12 text-gray-400">Loading…</td></tr>
                  ) : purchaseReturns.length === 0 ? (
                    <tr><td colSpan={7} className="text-center py-12 text-gray-400">No purchase returns found.</td></tr>
                  ) : purchaseReturns.map(pr => (
                    <tr key={pr.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 font-mono font-semibold text-rose-600">{pr.returnNumber}</td>
                      <td className="px-4 py-3 text-gray-600">{fmtDate(pr.returnDate)}</td>
                      <td className="px-4 py-3 font-medium text-gray-800">{pr.supplier.name}</td>
                      <td className="px-4 py-3 text-gray-600">{pr.warehouse.name}</td>
                      <td className="px-4 py-3">
                        <span className="bg-orange-50 text-orange-700 px-2 py-0.5 rounded text-xs">{pr.reason}</span>
                      </td>
                      <td className="px-4 py-3 font-bold text-gray-900">{fmt(Number(pr.total))}</td>
                      <td className="px-4 py-3"><StatusBadge status={pr.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ─── Accounts Payable ───────────────────────────────── */}
          {activeTab === "payables" && (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-4">
                <StatCard icon={DollarSign} label="Total Outstanding" value={fmt(totalOutstanding)} color="bg-red-100 text-red-600" />
                <StatCard icon={AlertTriangle} label="Overdue Bills" value={overdueCount} color="bg-amber-100 text-amber-600" />
                <StatCard icon={CheckCircle2} label="Active Payables" value={payables.filter(p => p.status !== "Paid").length} color="bg-blue-100 text-blue-600" />
              </div>

              <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-100">
                    <tr>
                      {["Bill Number","Supplier","Bill Date","Due Date","Bill Amount","Outstanding","Status"].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {loading ? (
                      <tr><td colSpan={7} className="text-center py-12 text-gray-400">Loading…</td></tr>
                    ) : payables.length === 0 ? (
                      <tr><td colSpan={7} className="text-center py-12 text-gray-400">No payables found.</td></tr>
                    ) : payables.map(p => (
                      <tr key={p.id} className={`hover:bg-gray-50 transition-colors ${p.isOverdue ? "bg-red-50/40" : ""}`}>
                        <td className="px-4 py-3 font-mono font-semibold text-gray-700">{p.billNumber}</td>
                        <td className="px-4 py-3 font-medium text-gray-800">{p.supplier.name}</td>
                        <td className="px-4 py-3 text-gray-600">{fmtDate(p.billDate)}</td>
                        <td className={`px-4 py-3 font-medium ${p.isOverdue ? "text-red-600" : "text-gray-700"}`}>
                          {fmtDate(p.dueDate)} {p.isOverdue && <span className="ml-1 text-xs bg-red-100 text-red-600 px-1 rounded">OVERDUE</span>}
                        </td>
                        <td className="px-4 py-3 font-semibold text-gray-900">{fmt(p.billAmount)}</td>
                        <td className="px-4 py-3 font-bold text-red-600">{fmt(p.amountOutstanding)}</td>
                        <td className="px-4 py-3"><StatusBadge status={p.isOverdue && p.status !== "Paid" ? "Overdue" : p.status} /></td>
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
    </SidebarLayout>
  );
}
