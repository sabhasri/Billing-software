"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  BookOpen,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  FolderTree,
  List,
  Sparkles,
  ChevronRight,
  ChevronDown,
  X,
  Building2,
  DollarSign,
  AlertCircle,
  ShieldAlert,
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

interface AccountItem {
  id: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  accountGroup: string;
  parentAccountId?: string;
  parentAccountCode?: string;
  parentAccountName?: string;
  childCount: number;
  description: string;
  openingBalance: number;
  currentBalance: number;
  currency: string;
  isActive: boolean;
  allowManualEntries: boolean;
}

interface SummaryMetrics {
  totalAccounts: number;
  assetsCount: number;
  liabilitiesCount: number;
  equityCount: number;
  revenueCount: number;
  expensesCount: number;
  inactiveCount: number;
}

export default function ChartOfAccountsPage() {
  return (
    <PermissionGuard permission="accounts.view">
      <ChartOfAccountsContent />
    </PermissionGuard>
  );
}

function ChartOfAccountsContent() {
  const [viewMode, setViewMode] = useState<"table" | "tree">("table");

  const [metrics, setMetrics] = useState<SummaryMetrics>({
    totalAccounts: 0,
    assetsCount: 0,
    liabilitiesCount: 0,
    equityCount: 0,
    revenueCount: 0,
    expensesCount: 0,
    inactiveCount: 0,
  });

  const [accounts, setAccounts] = useState<AccountItem[]>([]);
  const [treeData, setTreeData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");

  // Modal States
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountItem | null>(null);

  // Form Fields
  const [formCode, setFormCode] = useState("");
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<"Assets" | "Liabilities" | "Equity" | "Revenue" | "Expenses">("Assets");
  const [formGroup, setFormGroup] = useState("Cash");
  const [formParentId, setFormParentId] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formOpeningBal, setFormOpeningBal] = useState("0");
  const [formAllowManual, setFormAllowManual] = useState(true);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchAccountsData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterType !== "All") params.append("type", filterType);
      if (filterStatus !== "All") params.append("status", filterStatus);

      const [res, treeRes] = await Promise.all([
        fetch(`/api/accounts?${params}`),
        fetch("/api/accounts/tree"),
      ]);

      if (!res.ok) throw new Error("Failed to fetch Chart of Accounts");

      const data = await res.json();
      setAccounts(data.accounts || []);
      setMetrics(data.summary || {});

      if (treeRes.ok) {
        const tData = await treeRes.json();
        setTreeData(tData.tree || []);
      }
    } catch (err: any) {
      console.error("Fetch COA Error:", err);
      setError(err?.message || "Failed to load Chart of Accounts");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterType, filterStatus]);

  useEffect(() => {
    fetchAccountsData();
  }, [fetchAccountsData]);

  const getTypeBadgeClass = (type: string) => {
    switch (type) {
      case "Assets":
        return "bg-emerald-100 text-emerald-800 border-emerald-300 font-bold";
      case "Liabilities":
        return "bg-rose-100 text-rose-800 border-rose-300 font-bold";
      case "Equity":
        return "bg-indigo-100 text-indigo-800 border-indigo-300 font-bold";
      case "Revenue":
        return "bg-blue-100 text-blue-800 border-blue-300 font-bold";
      case "Expenses":
        return "bg-amber-100 text-amber-900 border-amber-300 font-bold";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200 font-medium";
    }
  };

  const resetForm = () => {
    setEditingAccount(null);
    setFormCode(`1${Math.floor(100 + Math.random() * 900)}`);
    setFormName("");
    setFormType("Assets");
    setFormGroup("Cash");
    setFormParentId("");
    setFormDescription("");
    setFormOpeningBal("0");
    setFormAllowManual(true);
  };

  const handleOpenCreate = () => {
    resetForm();
    setModalOpen(true);
  };

  const handleOpenEdit = (acc: AccountItem) => {
    setEditingAccount(acc);
    setFormCode(acc.accountCode);
    setFormName(acc.accountName);
    setFormType(acc.accountType as any);
    setFormGroup(acc.accountGroup);
    setFormParentId(acc.parentAccountId || "");
    setFormDescription(acc.description || "");
    setFormOpeningBal(String(acc.openingBalance));
    setFormAllowManual(acc.allowManualEntries);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCode.trim()) return triggerToast("Account Code is required", "error");
    if (!formName.trim()) return triggerToast("Account Name is required", "error");

    try {
      const payload = {
        accountCode: formCode.trim(),
        accountName: formName.trim(),
        accountType: formType,
        accountGroup: formGroup.trim(),
        parentAccountId: formParentId || undefined,
        description: formDescription.trim() || undefined,
        openingBalance: parseFloat(formOpeningBal) || 0,
        allowManualEntries: formAllowManual,
      };

      const url = editingAccount ? `/api/accounts/${editingAccount.id}` : "/api/accounts";
      const method = editingAccount ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to save account");
      }

      triggerToast(`Account "${formName}" saved successfully!`, "success");
      setModalOpen(false);
      fetchAccountsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleToggleActive = async (acc: AccountItem) => {
    try {
      const res = await fetch(`/api/accounts/${acc.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !acc.isActive }),
      });

      if (!res.ok) throw new Error("Failed to update account status");
      triggerToast(`Account "${acc.accountName}" ${!acc.isActive ? "activated" : "deactivated"}.`, "info");
      fetchAccountsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleDelete = async (acc: AccountItem) => {
    if (!confirm(`Are you sure you want to delete account "${acc.accountCode} - ${acc.accountName}"?`)) return;
    try {
      const res = await fetch(`/api/accounts/${acc.id}`, { method: "DELETE" });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to delete account");
      }

      triggerToast(`Account "${acc.accountName}" deleted successfully.`, "success");
      fetchAccountsData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    if (accounts.length === 0) return triggerToast("No accounts to export", "error");
    const headers = ["AccountCode", "AccountName", "AccountType", "AccountGroup", "OpeningBalance", "CurrentBalance", "Status"];
    const rows = [headers.join(",")];
    for (const a of accounts) {
      rows.push([
        `"${a.accountCode}"`,
        `"${a.accountName.replace(/"/g, '""')}"`,
        `"${a.accountType}"`,
        `"${a.accountGroup}"`,
        a.openingBalance,
        a.currentBalance,
        `"${a.isActive ? "Active" : "Inactive"}"`,
      ].join(","));
    }
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `BillMaster_Chart_Of_Accounts_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Chart of Accounts (COA)</>} subtitle="Enterprise financial ledger accounts, parent-child hierarchies, opening balances, and account group controls.">
          {/* View Mode Toggle */}<div className="bg-slate-100 p-1 rounded-xl flex items-center gap-1 border border-slate-200">
              <button
                onClick={() => setViewMode("table")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "table" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <List size={14} /> Table List
              </button>
              <button
                onClick={() => setViewMode("tree")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === "tree" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <FolderTree size={14} /> Tree View
              </button>
            </div><button
              onClick={fetchAccountsData}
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
            </button><CanDo permission="accounts.create">
              <button
                onClick={handleOpenCreate}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Create Account</span>
              </button>
            </CanDo>
        </PageHeader>
        <AccountingModuleTabs />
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


        {/* Dashboard Overview Cards */}
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Total Accounts</span>
            <div className="text-xl font-black text-white font-mono">{metrics.totalAccounts}</div>
            <p className="text-[9px] text-slate-400 font-semibold">Configured Ledger</p>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-700 tracking-wider">Assets</span>
            <div className="text-xl font-black text-emerald-950 font-mono">{metrics.assetsCount}</div>
            <p className="text-[9px] text-emerald-700/80 font-bold">1000 Series</p>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-rose-700 tracking-wider">Liabilities</span>
            <div className="text-xl font-black text-rose-950 font-mono">{metrics.liabilitiesCount}</div>
            <p className="text-[9px] text-rose-700/80 font-bold">2000 Series</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-indigo-700 tracking-wider">Equity</span>
            <div className="text-xl font-black text-indigo-950 font-mono">{metrics.equityCount}</div>
            <p className="text-[9px] text-indigo-700/80 font-bold">3000 Series</p>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-blue-700 tracking-wider">Revenue</span>
            <div className="text-xl font-black text-blue-950 font-mono">{metrics.revenueCount}</div>
            <p className="text-[9px] text-blue-700/80 font-bold">4000 Series</p>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-amber-900 tracking-wider">Expenses</span>
            <div className="text-xl font-black text-amber-950 font-mono">{metrics.expensesCount}</div>
            <p className="text-[9px] text-amber-800 font-bold">5000 Series</p>
          </div>

          <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-500 tracking-wider">Inactive</span>
            <div className="text-xl font-black text-slate-900 font-mono">{metrics.inactiveCount}</div>
            <p className="text-[9px] text-slate-500 font-semibold">Deactivated</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Account Code, Name, or Group..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Account Types</option>
              <option value="Assets">Assets (1000s)</option>
              <option value="Liabilities">Liabilities (2000s)</option>
              <option value="Equity">Equity (3000s)</option>
              <option value="Revenue">Revenue (4000s)</option>
              <option value="Expenses">Expenses (5000s)</option>
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active Accounts</option>
              <option value="Inactive">Inactive Accounts</option>
            </select>
          </div>
        </div>

        {/* Accounts Table View */}
        {viewMode === "table" && !loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Code</th>
                    <th className="py-3.5 px-4">Account Name & Description</th>
                    <th className="py-3.5 px-4 text-center">Type</th>
                    <th className="py-3.5 px-4">Account Group</th>
                    <th className="py-3.5 px-4">Parent Account</th>
                    <th className="py-3.5 px-4 text-right">Opening Balance</th>
                    <th className="py-3.5 px-4 text-right">Current Balance</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {accounts.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Code */}
                      <td className="py-3 px-4 font-mono font-black text-slate-900 text-xs">
                        {a.accountCode}
                      </td>

                      {/* Name & Description */}
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs">{a.accountName}</div>
                        {a.description && <div className="text-[10px] text-slate-400 font-semibold">{a.description}</div>}
                      </td>

                      {/* Type */}
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${getTypeBadgeClass(a.accountType)}`}>
                          {a.accountType}
                        </span>
                      </td>

                      {/* Group */}
                      <td className="py-3 px-4 font-semibold text-slate-700">{a.accountGroup}</td>

                      {/* Parent */}
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                        {a.parentAccountCode ? `${a.parentAccountCode} - ${a.parentAccountName}` : "—"}
                      </td>

                      {/* Opening Balance */}
                      <td className="py-3 px-4 text-right font-mono text-slate-600">
                        {currencySymbol}{a.openingBalance.toFixed(2)}
                      </td>

                      {/* Current Balance */}
                      <td className="py-3 px-4 text-right font-mono font-black text-slate-900">
                        {currencySymbol}{a.currentBalance.toFixed(2)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <button
                          onClick={() => handleToggleActive(a)}
                          className={`text-[10px] px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer ${
                            a.isActive ? "bg-emerald-100 text-emerald-800 border border-emerald-300" : "bg-slate-100 text-slate-500 border border-slate-300"
                          }`}
                        >
                          {a.isActive ? "Active" : "Inactive"}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenEdit(a)}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="Edit Account"
                          >
                            <Edit2 size={15} />
                          </button>

                          <button
                            onClick={() => handleDelete(a)}
                            className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                            title="Delete Account"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {accounts.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <BookOpen size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No ledger accounts match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Accounts Tree Hierarchy View */}
        {viewMode === "tree" && !loading && (
          <div className="space-y-4">
            {treeData.map((categoryGroup) => (
              <div key={categoryGroup.type} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs px-3 py-1 rounded-full border ${getTypeBadgeClass(categoryGroup.type)}`}>
                      {categoryGroup.type}
                    </span>
                    <span className="text-xs font-bold text-slate-500">({categoryGroup.totalAccounts} Accounts)</span>
                  </div>
                  <div className="font-mono font-black text-slate-900 text-sm">
                    Group Balance: {currencySymbol}{categoryGroup.totalBalance.toFixed(2)}
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  {categoryGroup.accounts.map((acc: any) => (
                    <div key={acc.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 font-mono font-extrabold text-slate-900">
                          <span>{acc.accountCode}</span>
                          <span>—</span>
                          <span className="font-sans text-slate-800">{acc.accountName}</span>
                          <span className="text-[10px] text-slate-400 font-semibold">({acc.accountGroup})</span>
                        </div>
                        <div className="font-mono font-bold text-slate-900">
                          {currencySymbol}{acc.currentBalance.toFixed(2)}
                        </div>
                      </div>

                      {/* Nested Children */}
                      {acc.children && acc.children.length > 0 && (
                        <div className="pl-6 border-l-2 border-slate-200 space-y-1.5 mt-2">
                          {acc.children.map((child: any) => (
                            <div key={child.id} className="flex items-center justify-between py-1 px-3 bg-white border border-slate-100 rounded-lg text-xs">
                              <span className="font-mono font-semibold text-slate-700">{child.accountCode} - {child.accountName}</span>
                              <span className="font-mono font-bold text-slate-900">{currencySymbol}{child.currentBalance.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── CREATE / EDIT ACCOUNT MODAL ───────────────────────────────────── */}
        {modalOpen && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <BookOpen size={20} className="text-emerald-600" />
                  <span>{editingAccount ? `Edit Account: ${editingAccount.accountCode}` : "Create Ledger Account"}</span>
                </h3>
                <button onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Code */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Account Code *</label>
                    <input
                      type="text"
                      required
                      disabled={!!editingAccount}
                      placeholder="e.g. 1020"
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold disabled:opacity-60"
                    />
                  </div>

                  {/* Name */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Account Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Petty Cash"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                    />
                  </div>

                  {/* Type */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Account Type *</label>
                    <select
                      value={formType}
                      disabled={!!editingAccount}
                      onChange={(e) => setFormType(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold cursor-pointer disabled:opacity-60"
                    >
                      <option value="Assets">Assets (1000s)</option>
                      <option value="Liabilities">Liabilities (2000s)</option>
                      <option value="Equity">Equity (3000s)</option>
                      <option value="Revenue">Revenue (4000s)</option>
                      <option value="Expenses">Expenses (5000s)</option>
                    </select>
                  </div>

                  {/* Group */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Account Group *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Cash, Bank, Sales, Rent"
                      value={formGroup}
                      onChange={(e) => setFormGroup(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                    />
                  </div>

                  {/* Parent Account */}
                  <div className="col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Parent Account (Optional)</label>
                    <select
                      value={formParentId}
                      onChange={(e) => setFormParentId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="">None (Top-Level Account)</option>
                      {accounts
                        .filter((a) => a.accountType === formType && (!editingAccount || a.id !== editingAccount.id))
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.accountCode} - {a.accountName}
                          </option>
                        ))}
                    </select>
                  </div>

                  {/* Opening Balance */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Opening Balance</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formOpeningBal}
                      onChange={(e) => setFormOpeningBal(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                    />
                  </div>

                  {/* Description */}
                  <div className="col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Description</label>
                    <textarea
                      rows={2}
                      placeholder="Account purpose or usage instructions..."
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Save Account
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
