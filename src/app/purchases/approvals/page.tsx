"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Search,
  RefreshCw,
  Download,
  Printer,
  Eye,
  Check,
  X,
  RotateCcw,
  Ban,
  FileText,
  ShoppingCart,
  Warehouse,
  Users,
  Building2,
  Calendar,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  MessageSquare
} from "lucide-react";

interface PendingApprovalItem {
  id: string;
  referenceId: string;
  documentNumber: string;
  type: "PR" | "PO";
  requestDate: string;
  expectedDate?: string | null;
  requestedBy: string;
  warehouse: string;
  supplier: string;
  priority: string;
  status: string;
  totalAmount: number;
  itemCount: number;
  items: any[];
}

interface ApprovalHistoryRecord {
  id: string;
  approvalType: string;
  referenceId: string;
  approvalLevel: number;
  action: string;
  remarks?: string | null;
  approvedAt?: string | null;
  createdAt: string;
  approver?: { name: string; email: string };
}

export default function PurchaseApprovalsPage() {
  return (
    <PermissionGuard permission="products.view">
      <PurchaseApprovalsContent />
    </PermissionGuard>
  );
}

function PurchaseApprovalsContent() {
  // Tab State
  const [activeTab, setActiveTab] = useState<"pending" | "history">("pending");

  // Data States
  const [pendingItems, setPendingItems] = useState<PendingApprovalItem[]>([]);
  const [historyItems, setHistoryItems] = useState<ApprovalHistoryRecord[]>([]);
  const [summaryStats, setSummaryStats] = useState({
    pendingPRsCount: 0,
    pendingPOsCount: 0,
    totalPending: 0,
    approvedToday: 0,
    rejectedToday: 0,
    waitingForMyApproval: 0,
    avgApprovalTimeHours: 2.4,
    approvalSuccessRate: 95,
    approvalSlaPercent: 98,
  });
  const [loading, setLoading] = useState(true);

  // Metadata States
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All"); // All, PR, PO
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("All");

  // Modal States
  const [activeModal, setActiveModal] = useState<"detail" | "action" | null>(null);
  const [selectedItem, setSelectedItem] = useState<PendingApprovalItem | null>(null);
  const [selectedDocDetails, setSelectedDocDetails] = useState<any | null>(null);
  const [actionType, setActionType] = useState<"Approved" | "Rejected" | "Request Changes" | "Cancelled">("Approved");
  const [actionRemarks, setActionRemarks] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Toast State
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Dashboard & Pending Approvals
  const fetchDashboard = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/purchase-approvals?view=dashboard");
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const json = await res.json();

      setPendingItems(json.pendingItems || []);
      if (json.summaryStats) setSummaryStats(json.summaryStats);
    } catch (err: any) {
      console.error("Dashboard fetch error:", err);
      triggerToast("Failed to load approval dashboard data", "error");
    } finally {
      setLoading(false);
    }
  };

  // Fetch Approval History
  const fetchHistory = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        view: "history",
        approvalType: typeFilter,
        action: actionFilter,
        search: searchQuery,
      });

      const res = await fetch(`/api/purchase-approvals?${params}`);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const json = await res.json();

      setHistoryItems(json.history || []);
    } catch (err: any) {
      console.error("History fetch error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Load Metadata
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [whRes, suppRes] = await Promise.all([
          fetch("/api/warehouses"),
          fetch("/api/suppliers"),
        ]);
        if (whRes.ok) {
          const whs = await whRes.json();
          setWarehouses(whs.map((w: any) => ({ id: w.id, name: w.name })));
        }
        if (suppRes.ok) {
          const supps = await suppRes.json();
          setSuppliers(Array.isArray(supps) ? supps.map((s: any) => ({ id: s.id, name: s.name })) : []);
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  useEffect(() => {
    if (activeTab === "pending") {
      fetchDashboard();
    } else {
      fetchHistory();
    }
  }, [activeTab, typeFilter, actionFilter, searchQuery]);

  // Open Document Detail Modal
  const handleOpenDetail = async (item: PendingApprovalItem) => {
    setSelectedItem(item);
    setSelectedDocDetails(null);
    setActiveModal("detail");

    try {
      const res = await fetch(`/api/purchase-approvals/${item.referenceId}?type=${item.type}`);
      if (res.ok) {
        const json = await res.json();
        setSelectedDocDetails(json.data);
      }
    } catch (err) {
      console.error("Error fetching doc details:", err);
    }
  };

  // Trigger Action Modal (Approve, Reject, Request Changes, Cancel)
  const handleTriggerAction = (item: PendingApprovalItem, action: "Approved" | "Rejected" | "Request Changes" | "Cancelled") => {
    setSelectedItem(item);
    setActionType(action);
    setActionRemarks("");
    setActiveModal("action");
  };

  // Execute Action API Call
  const handleExecuteAction = async () => {
    if (!selectedItem) return;
    setActionLoading(true);

    try {
      const endpoint = actionType === "Approved" ? "approve" :
                       actionType === "Rejected" ? "reject" :
                       actionType === "Request Changes" ? "request-changes" : "cancel";

      const res = await fetch(`/api/purchase-approvals/${selectedItem.referenceId}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approvalType: selectedItem.type,
          approvalLevel: 1,
          remarks: actionRemarks.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to ${actionType.toLowerCase()} document`);
      }

      triggerToast(`Document ${selectedItem.documentNumber} successfully ${actionType.toLowerCase()}!`, "success");
      setActiveModal(null);
      await fetchDashboard();
    } catch (err: any) {
      triggerToast(err.message || "Approval action failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Export History CSV
  const handleExportCSV = () => {
    if (historyItems.length === 0) return triggerToast("No approval logs to export", "info");

    const headers = ["Approval ID", "Type", "Reference ID", "Level", "Action", "Approver", "Timestamp", "Remarks"];
    const rows = historyItems.map(h => [
      h.id,
      h.approvalType,
      h.referenceId,
      h.approvalLevel,
      h.action,
      `"${h.approver?.name || "System"}"`,
      new Date(h.createdAt).toLocaleString(),
      `"${h.remarks || ""}"`
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Purchase_Approvals_Log_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported Approval Logs to CSV", "success");
  };

  // Filtered Pending Items
  const filteredPendingItems = useMemo(() => {
    return pendingItems.filter((item) => {
      if (typeFilter !== "All" && item.type !== typeFilter) return false;
      if (warehouseFilter && item.warehouse !== warehouseFilter) return false;
      if (supplierFilter && item.supplier !== supplierFilter) return false;
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        return (
          item.documentNumber.toLowerCase().includes(q) ||
          item.requestedBy.toLowerCase().includes(q) ||
          item.supplier.toLowerCase().includes(q) ||
          item.warehouse.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [pendingItems, typeFilter, warehouseFilter, supplierFilter, searchQuery]);

  return (
    <SidebarLayout title="Purchase Approval Workflow">
      <div className="bm-page">
        <PageHeader title="Purchase Approvals" subtitle="Requests and orders waiting for a decision" />
        <div className="bm-page-body font-sans">
        
        {/* Toast Notification */}
        {toast && (
          <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toast.type === "error" ? "bg-rose-950 text-rose-100 border-rose-800" :
            toast.type === "info" ? "bg-blue-950 text-blue-100 border-blue-800" : "bg-emerald-950 text-emerald-100 border-emerald-800"
          }`}>
            <span>{toast.message}</span>
          </div>
        )}

        {/* Dashboard Widgets */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Pending PRs</span>
              <FileText size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-amber-950 mt-2">{summaryStats.pendingPRsCount}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-blue-200 bg-blue-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">Pending POs</span>
              <ShoppingCart size={16} className="text-blue-500" />
            </div>
            <p className="text-2xl font-black text-blue-950 mt-2">{summaryStats.pendingPOsCount}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Approved Today</span>
              <CheckCircle2 size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-emerald-950 mt-2">{summaryStats.approvedToday}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-rose-200 bg-rose-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Rejected Today</span>
              <XCircle size={16} className="text-rose-500" />
            </div>
            <p className="text-2xl font-black text-rose-950 mt-2">{summaryStats.rejectedToday}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-purple-200 bg-purple-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">Approval Success</span>
              <TrendingUp size={16} className="text-purple-500" />
            </div>
            <p className="text-2xl font-black text-purple-950 mt-2">{summaryStats.approvalSuccessRate}%</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Avg SLA Time</span>
              <Clock size={16} className="text-slate-400" />
            </div>
            <p className="text-xl font-black text-slate-900 mt-2">{summaryStats.avgApprovalTimeHours} hrs</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab("pending")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === "pending"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <Clock size={14} /> Pending Approvals ({filteredPendingItems.length})
            </button>

            <button
              onClick={() => setActiveTab("history")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === "history"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <ShieldCheck size={14} /> Immutable Audit History
            </button>
          </div>

          {activeTab === "history" && (
            <button
              onClick={handleExportCSV}
              className="px-3 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Download size={14} /> Export CSV
            </button>
          )}
        </div>

        {/* Toolbar & Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search document #, requester, supplier..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
              >
                <option value="All">All Types (PR & PO)</option>
                <option value="PR">Purchase Requisition (PR)</option>
                <option value="PO">Purchase Order (PO)</option>
              </select>

              {activeTab === "pending" ? (
                <>
                  <select
                    value={warehouseFilter}
                    onChange={(e) => setWarehouseFilter(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none max-w-[140px] truncate"
                  >
                    <option value="">All Warehouses</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.name}>{w.name}</option>
                    ))}
                  </select>
                </>
              ) : (
                <select
                  value={actionFilter}
                  onChange={(e) => setActionFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
                >
                  <option value="All">All Actions</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Request Changes">Request Changes</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              )}

              <button
                onClick={activeTab === "pending" ? fetchDashboard : fetchHistory}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
                title="Refresh"
              >
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              </button>
            </div>

          </div>
        </div>

        {/* Tab 1: Pending Approvals Grid */}
        {activeTab === "pending" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Document #</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Requested Date</th>
                    <th className="py-3.5 px-4">Requester</th>
                    <th className="py-3.5 px-4">Warehouse & Supplier</th>
                    <th className="py-3.5 px-4 text-center">Items</th>
                    <th className="py-3.5 px-4 text-right">Total Amount</th>
                    <th className="py-3.5 px-4 text-center">Quick Decision Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                        Loading Pending Approvals...
                      </td>
                    </tr>
                  ) : filteredPendingItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <CheckCircle2 size={32} className="mx-auto mb-2 opacity-30 text-emerald-500" />
                        No pending approvals requiring decision! All documents processed.
                      </td>
                    </tr>
                  ) : (
                    filteredPendingItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-black text-blue-600 font-mono">
                          {item.documentNumber}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${
                            item.type === "PR" ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-cyan-50 text-cyan-800 border-cyan-200"
                          }`}>
                            {item.type === "PR" ? "Requisition (PR)" : "Purchase Order (PO)"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {new Date(item.requestDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {item.requestedBy}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          <div><strong>WH:</strong> {item.warehouse}</div>
                          <div className="text-[10px] text-slate-400">Supp: {item.supplier}</div>
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-800">
                          {item.itemCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900">
                          ₹{item.totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => handleOpenDetail(item)}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs flex items-center gap-1"
                              title="Review Document Details"
                            >
                              <Eye size={14} /> Review
                            </button>

                            <button
                              onClick={() => handleTriggerAction(item, "Approved")}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 shadow-xs"
                              title="Approve Document"
                            >
                              <Check size={14} /> Approve
                            </button>

                            <button
                              onClick={() => handleTriggerAction(item, "Rejected")}
                              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-lg text-xs flex items-center gap-1 shadow-xs"
                              title="Reject Document"
                            >
                              <X size={14} /> Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: Approval History Log */}
        {activeTab === "history" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Timestamp</th>
                    <th className="py-3.5 px-4">Type</th>
                    <th className="py-3.5 px-4">Reference ID</th>
                    <th className="py-3.5 px-4 text-center">Approval Level</th>
                    <th className="py-3.5 px-4">Action</th>
                    <th className="py-3.5 px-4">Approver</th>
                    <th className="py-3.5 px-4">Audit Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                        Loading Approval Audit Log...
                      </td>
                    </tr>
                  ) : historyItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-slate-400">
                        <FileText size={32} className="mx-auto mb-2 opacity-30" />
                        No approval log entries found.
                      </td>
                    </tr>
                  ) : (
                    historyItems.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 text-slate-600">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            log.approvalType === "PR" ? "bg-amber-50 text-amber-800 border-amber-200" : "bg-cyan-50 text-cyan-800 border-cyan-200"
                          }`}>
                            {log.approvalType}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-800">
                          {log.referenceId}
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-700">
                          Level {log.approvalLevel}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                            log.action === "Approved" ? "bg-emerald-100 text-emerald-800" :
                            log.action === "Rejected" ? "bg-rose-100 text-rose-800" :
                            log.action === "Request Changes" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"
                          }`}>
                            {log.action}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {log.approver?.name || "System Admin"}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500 italic">
                          {log.remarks || "No remarks provided"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal: Document Review & Action */}
        {activeModal === "detail" && selectedItem && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    Review {selectedItem.type === "PR" ? "Requisition" : "Purchase Order"} {selectedItem.documentNumber}
                  </h3>
                  <p className="text-xs text-slate-400">Requested on {new Date(selectedItem.requestDate).toLocaleString()}</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Target Warehouse</span>
                    <p className="font-bold text-slate-900">{selectedItem.warehouse}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Supplier</span>
                    <p className="font-bold text-slate-900">{selectedItem.supplier}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Requester</span>
                    <p className="font-bold text-slate-900">{selectedItem.requestedBy}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Total Value</span>
                    <p className="font-black text-slate-900 text-sm">₹{selectedItem.totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
                  </div>
                </div>

                {/* Items Grid */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3 text-center">Current Stock</th>
                        <th className="py-2.5 px-3 text-center">Requested / Ordered Qty</th>
                        <th className="py-2.5 px-3 text-right">Unit Price</th>
                        <th className="py-2.5 px-3 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedItem.items.map((item: any, idx: number) => {
                        const qty = item.quantity || item.orderedQty || 1;
                        const price = Number(item.expectedCost || item.purchasePrice || 0);

                        return (
                          <tr key={idx}>
                            <td className="py-3 px-3">
                              <span className="font-bold text-slate-900">{item.product?.name || "Product Item"}</span>
                              <div className="text-[10px] text-slate-400 font-mono">SKU: {item.product?.sku || "N/A"}</div>
                            </td>
                            <td className="py-3 px-3 text-center font-bold text-slate-600">
                              {item.product?.currentStock || 0}
                            </td>
                            <td className="py-3 px-3 text-center font-black text-blue-600">
                              {qty}
                            </td>
                            <td className="py-3 px-3 text-right">
                              ₹{price.toFixed(2)}
                            </td>
                            <td className="py-3 px-3 text-right font-black text-slate-900">
                              ₹{(qty * price).toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Approvals History Timeline */}
                {selectedDocDetails?.approvals && selectedDocDetails.approvals.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 text-xs">Previous Approval Actions Log</h4>
                    <div className="space-y-1.5">
                      {selectedDocDetails.approvals.map((app: any) => (
                        <div key={app.id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-slate-800">{app.action}</span> by <span className="font-semibold text-slate-600">{app.user?.name || "Approver"}</span>
                            {app.comments && <p className="text-[11px] text-slate-500 italic mt-0.5">"{app.comments}"</p>}
                          </div>
                          <span className="text-[10px] text-slate-400">{new Date(app.createdAt).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons in Modal */}
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs">
                  Close
                </button>

                <div className="flex gap-2">
                  <button
                    onClick={() => handleTriggerAction(selectedItem, "Request Changes")}
                    className="px-3.5 py-2 bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 font-bold rounded-xl text-xs flex items-center gap-1"
                  >
                    <RotateCcw size={14} /> Request Changes
                  </button>

                  <button
                    onClick={() => handleTriggerAction(selectedItem, "Rejected")}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-xs"
                  >
                    <X size={14} /> Reject Document
                  </button>

                  <button
                    onClick={() => handleTriggerAction(selectedItem, "Approved")}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md shadow-emerald-600/20"
                  >
                    <Check size={14} /> Approve Document
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* Modal: Action Remarks (Approve/Reject/Request Changes) */}
        {activeModal === "action" && selectedItem && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <h3 className="font-extrabold text-slate-900 text-base">
                Confirm {actionType} for {selectedItem.documentNumber}
              </h3>
              <p className="text-xs text-slate-500">
                Please enter optional audit remarks or approval comments:
              </p>
              <textarea
                rows={3}
                placeholder="Enter remarks or approval notes..."
                value={actionRemarks}
                onChange={(e) => setActionRemarks(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-semibold focus:outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs">
                  Cancel
                </button>
                <button
                  onClick={handleExecuteAction}
                  disabled={actionLoading}
                  className={`px-5 py-2 font-bold text-white rounded-xl text-xs flex items-center gap-1.5 shadow-md ${
                    actionType === "Approved" ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20" :
                    actionType === "Rejected" ? "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20" : "bg-amber-600 hover:bg-amber-700"
                  }`}
                >
                  {actionLoading && <RefreshCw size={13} className="animate-spin" />}
                  Confirm {actionType.toUpperCase()}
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
