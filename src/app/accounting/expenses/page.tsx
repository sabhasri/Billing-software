"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  Receipt,
  Plus,
  Search,
  Download,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  PieChart,
  Tag,
  DollarSign,
  FileSpreadsheet,
  AlertTriangle,
  SlidersHorizontal,
  Layers,
  Check,
  Ban,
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

interface ExpenseCategoryItem {
  id: string;
  name: string;
  code: string;
  description: string;
  budgetLimit: number;
  isTaxApplicable: boolean;
}

interface ExpenseItem {
  id: string;
  expenseNumber: string;
  expenseDate: string;
  categoryName: string;
  categoryId: string;
  amount: number;
  taxAmount: number;
  totalAmount: number;
  paymentMethod: string;
  description: string;
  invoiceNumber: string;
  receiptUrl?: string | null;
  status: string;
  createdBy: string;
  approvedBy?: string | null;
}

export default function ExpensesPage() {
  return (
    <PermissionGuard permission="expenses.view">
      <ExpensesContent />
    </PermissionGuard>
  );
}

function ExpensesContent() {
  const [summary, setSummary] = useState({
    monthlyExpenses: 0,
    pendingApprovalsCount: 0,
    totalExpensesCount: 0,
  });

  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [categories, setCategories] = useState<ExpenseCategoryItem[]>([]);
  const [cashAccounts, setCashAccounts] = useState<{ id: string; cashDrawerName: string }[]>([]);
  const [bankAccounts, setBankAccounts] = useState<{ id: string; accountName: string; bankName: string }[]>([]);

  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  // Modals
  const [activeModal, setActiveModal] = useState<"recordExpense" | "manageCategories" | null>(null);

  // Form States
  const [expCategoryId, setExpCategoryId] = useState("");
  const [expPaymentMethod, setExpPaymentMethod] = useState("Cash");
  const [expCashAccountId, setExpCashAccountId] = useState("");
  const [expBankAccountId, setExpBankAccountId] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expTaxAmount, setExpTaxAmount] = useState("0");
  const [expDate, setExpDate] = useState(new Date().toISOString().split("T")[0]);
  const [expInvoiceNo, setExpInvoiceNo] = useState("");
  const [expDesc, setExpDesc] = useState("");
  const [expAutoApprove, setExpAutoApprove] = useState(true);

  // New Category Form State
  const [catName, setCatName] = useState("");
  const [catCode, setCatCode] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catBudgetLimit, setCatBudgetLimit] = useState("0");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchExpensesData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterCategory !== "All") params.append("categoryId", filterCategory);
      if (filterStatus !== "All") params.append("status", filterStatus);

      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const [eRes, cRes, cashRes, bankRes] = await Promise.all([
        fetch(`/api/expenses?${params}`),
        fetch("/api/expense-categories"),
        fetch("/api/cash"),
        fetch("/api/banks"),
      ]);

      if (eRes.ok) {
        const data = await eRes.json();
        setExpenses(data.expenses || []);
        setSummary(data.summary || {});
        setTotalCount(data.total || 0);
      }

      if (cRes.ok) {
        const catData = await cRes.json();
        setCategories(catData || []);
        if (catData.length > 0 && !expCategoryId) setExpCategoryId(catData[0].id);
      }

      if (cashRes.ok) {
        const cashData = await cashRes.json();
        const cList = cashData.cashAccounts || [];
        setCashAccounts(cList);
        if (cList.length > 0 && !expCashAccountId) setExpCashAccountId(cList[0].id);
      }

      if (bankRes.ok) {
        const bankData = await bankRes.json();
        const bList = bankData.bankAccounts || [];
        setBankAccounts(bList);
        if (bList.length > 0 && !expBankAccountId) setExpBankAccountId(bList[0].id);
      }
    } catch (err: any) {
      console.error("Fetch Expenses Error:", err);
    } fontally: {
      setLoading(false);
    }
  }, [searchQuery, filterCategory, filterStatus, currentPage, pageSize, expCategoryId, expCashAccountId, expBankAccountId]);

  useEffect(() => {
    fetchExpensesData();
  }, [fetchExpensesData]);

  const handleRecordExpenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(expAmount);
    const tax = parseFloat(expTaxAmount) || 0;
    if (!expCategoryId) return triggerToast("Expense Category is required", "error");
    if (isNaN(amt) || amt <= 0) return triggerToast("Amount must be greater than zero", "error");

    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: expCategoryId,
          paymentMethod: expPaymentMethod,
          cashAccountId: expPaymentMethod === "Cash" ? expCashAccountId : undefined,
          bankAccountId: expPaymentMethod !== "Cash" ? expBankAccountId : undefined,
          amount: amt,
          taxAmount: tax,
          expenseDate: expDate,
          invoiceNumber: expInvoiceNo.trim() || undefined,
          description: expDesc.trim() || undefined,
          autoApprove: expAutoApprove,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to record expense");
      }

      triggerToast("Expense recorded successfully!", "success");
      setActiveModal(null);
      fetchExpensesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleCreateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim() || !catCode.trim()) return triggerToast("Category Name & Code are required", "error");

    try {
      const res = await fetch("/api/expense-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName.trim(),
          code: catCode.trim(),
          description: catDesc.trim() || undefined,
          budgetLimit: parseFloat(catBudgetLimit) || 0,
        }),
      });

      if (!res.ok) throw new Error("Failed to create expense category");
      triggerToast("Expense category created!", "success");
      setCatName("");
      setCatCode("");
      setCatDesc("");
      setCatBudgetLimit("0");
      fetchExpensesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleApproveExpense = async (expId: string) => {
    try {
      const res = await fetch("/api/expenses/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expenseId: expId }),
      });

      if (!res.ok) throw new Error("Failed to approve expense");
      triggerToast("Expense approved and posted to General Ledger!", "success");
      fetchExpensesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleRejectExpense = async (expId: string) => {
    try {
      const res = await fetch("/api/expenses/reject", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expenseId: expId, remarks: "Rejected by manager" }),
      });

      if (!res.ok) throw new Error("Failed to reject expense");
      triggerToast("Expense rejected.", "info");
      fetchExpensesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = () => {
    window.open("/api/expenses/reports?type=register&format=csv", "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Expense Management</>} subtitle="Operating expenses recording, category budget monitoring, multi-level approvals, receipt tracking, and automatic GL posting.">
          <button
              onClick={fetchExpensesData}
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
            </button><CanDo permission="expenses.manage">
              <button
                onClick={() => setActiveModal("manageCategories")}
                className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-xl text-xs font-black flex items-center gap-1.5 border border-indigo-200 transition-colors cursor-pointer"
              >
                <Tag size={15} />
                <span>Expense Categories</span>
              </button>
            </CanDo><CanDo permission="expenses.create">
              <button
                onClick={() => setActiveModal("recordExpense")}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Record New Expense</span>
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
        <div className="bm-cards grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-900 text-white rounded-3xl p-5 space-y-2 shadow-sm border border-slate-800">
            <span className="block text-xs text-slate-400 font-bold uppercase tracking-wider">This Month's Total Expenses</span>
            <div className="text-2xl font-black text-white font-mono">{currencySymbol}{summary.monthlyExpenses.toFixed(2)}</div>
            <p className="text-[10px] text-slate-400 font-semibold">Approved Operational Expenditures</p>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-3xl p-5 space-y-2 shadow-xs">
            <span className="block text-xs text-amber-900 font-extrabold uppercase tracking-wider">Pending Approvals</span>
            <div className="text-2xl font-black text-amber-950 font-mono">{summary.pendingApprovalsCount}</div>
            <p className="text-[10px] text-amber-800 font-bold">Awaiting Manager Authorization</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-3xl p-5 space-y-2 shadow-xs">
            <span className="block text-xs text-indigo-900 font-extrabold uppercase tracking-wider">Expense Categories</span>
            <div className="text-2xl font-black text-indigo-950 font-mono">{categories.length}</div>
            <p className="text-[10px] text-indigo-800 font-bold">Active Budget Categories</p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Expense #, Description, Invoice #..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            <select
              value={filterCategory}
              onChange={(e) => { setFilterCategory(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending Approval</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
        </div>

        {/* Expenses Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Expense No & Date</th>
                    <th className="py-3.5 px-4">Category & Method</th>
                    <th className="py-3.5 px-4">Description</th>
                    <th className="py-3.5 px-4 text-right">Net Amount</th>
                    <th className="py-3.5 px-4 text-right">Tax Amount</th>
                    <th className="py-3.5 px-4 text-right">Total Amount</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {expenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-mono font-black text-slate-900 text-xs">{exp.expenseNumber}</div>
                        <div className="text-[10px] text-slate-400 font-semibold">{exp.expenseDate}</div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-800">{exp.categoryName}</div>
                        <div className="text-[10px] font-semibold text-slate-500">{exp.paymentMethod}</div>
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-slate-700 max-w-xs truncate">
                        {exp.description}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono text-slate-700">
                        {currencySymbol}{exp.amount.toFixed(2)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono text-slate-500">
                        {currencySymbol}{exp.taxAmount.toFixed(2)}
                      </td>

                      <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900 text-sm">
                        {currencySymbol}{exp.totalAmount.toFixed(2)}
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${
                          exp.status === "Approved" ? "bg-emerald-100 text-emerald-900 border-emerald-300" :
                          exp.status === "Pending" ? "bg-amber-100 text-amber-900 border-amber-300" :
                          "bg-rose-100 text-rose-900 border-rose-300"
                        }`}>
                          {exp.status}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        {exp.status === "Pending" && (
                          <div className="flex items-center justify-end gap-1.5">
                            <CanDo permission="expenses.approve">
                              <button
                                onClick={() => handleApproveExpense(exp.id)}
                                className="p-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg transition-colors cursor-pointer"
                                title="Approve Expense"
                              >
                                <Check size={14} />
                              </button>
                            </CanDo>

                            <CanDo permission="expenses.reject">
                              <button
                                onClick={() => handleRejectExpense(exp.id)}
                                className="p-1.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded-lg transition-colors cursor-pointer"
                                title="Reject Expense"
                              >
                                <Ban size={14} />
                              </button>
                            </CanDo>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}

                  {expenses.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <Receipt size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No operational expenses match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {expenses.length} of {totalCount} expenses</span>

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
                  disabled={expenses.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── RECORD EXPENSE MODAL ────────────────────────────────────────── */}
        {activeModal === "recordExpense" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Receipt size={20} className="text-emerald-600" />
                  <span>Record Operational Expense</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleRecordExpenseSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Expense Category *</label>
                  <select
                    value={expCategoryId}
                    onChange={(e) => setExpCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name} {c.budgetLimit > 0 ? `(Budget: ₹${c.budgetLimit})` : ""}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Payment Method *</label>
                    <select
                      value={expPaymentMethod}
                      onChange={(e) => setExpPaymentMethod(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="UPI">UPI</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Credit Card">Credit Card</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                      {expPaymentMethod === "Cash" ? "Cash Drawer *" : "Bank Account *"}
                    </label>
                    {expPaymentMethod === "Cash" ? (
                      <select
                        value={expCashAccountId}
                        onChange={(e) => setExpCashAccountId(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                      >
                        {cashAccounts.map((c) => (
                          <option key={c.id} value={c.id}>{c.cashDrawerName}</option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={expBankAccountId}
                        onChange={(e) => setExpBankAccountId(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                      >
                        {bankAccounts.map((b) => (
                          <option key={b.id} value={b.id}>{b.accountName} ({b.bankName})</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Net Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">GST / Tax Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      value={expTaxAmount}
                      onChange={(e) => setExpTaxAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Description / Reason</label>
                  <textarea
                    rows={2}
                    placeholder="Expense details or purpose..."
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="autoApprove"
                    checked={expAutoApprove}
                    onChange={(e) => setExpAutoApprove(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-violet-500"
                  />
                  <label htmlFor="autoApprove" className="font-bold text-slate-700 text-xs">Approve Immediately & Post to General Ledger</label>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Save Expense
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── MANAGE CATEGORIES MODAL ─────────────────────────────────────── */}
        {activeModal === "manageCategories" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-100 p-6 space-y-4 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Tag size={20} className="text-indigo-600" />
                  <span>Expense Categories & Budget Limits</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {/* Add New Category Form */}
              <form onSubmit={handleCreateCategorySubmit} className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 text-xs">
                <h4 className="font-extrabold text-slate-900">Add New Category</h4>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <input
                      type="text"
                      required
                      placeholder="Category Name"
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-bold"
                    />
                  </div>
                  <div>
                    <input
                      type="text"
                      required
                      placeholder="Code (e.g. EXP-FUEL)"
                      value={catCode}
                      onChange={(e) => setCatCode(e.target.value)}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-mono font-bold"
                    />
                  </div>
                  <div>
                    <input
                      type="number"
                      placeholder="Monthly Budget Limit (₹)"
                      value={catBudgetLimit}
                      onChange={(e) => setCatBudgetLimit(e.target.value)}
                      className="w-full px-3 py-2 bg-white border rounded-xl font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button type="submit" className="px-4 py-1.5 bg-indigo-600 text-white font-bold rounded-xl text-xs cursor-pointer">
                    Add Category
                  </button>
                </div>
              </form>

              {/* Categories Table */}
              <div className="overflow-y-auto flex-1 border border-slate-200 rounded-2xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                    <tr>
                      <th className="p-3">Category Name</th>
                      <th className="p-3">Code</th>
                      <th className="p-3">Description</th>
                      <th className="p-3 text-right">Monthly Budget Limit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {categories.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="p-3 font-bold text-slate-900">{c.name}</td>
                        <td className="p-3 font-mono font-bold text-indigo-700">{c.code}</td>
                        <td className="p-3 text-slate-600">{c.description || "—"}</td>
                        <td className="p-3 text-right font-mono font-extrabold text-slate-900">
                          {c.budgetLimit > 0 ? `${currencySymbol}${c.budgetLimit.toFixed(2)}` : "No Limit"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button onClick={() => setActiveModal(null)} className="px-5 py-2 bg-slate-900 text-white font-bold rounded-xl">
                  Close Categories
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
