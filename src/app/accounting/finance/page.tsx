"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  PieChart,
  FileText,
  BarChart3,
  Download,
  RefreshCw,
  Plus,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  Landmark,
  Wallet,
  ShieldCheck,
  Scale,
  Percent,
  Receipt,
  Building2,
  SlidersHorizontal,
  ChevronRight,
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

export default function FinancialManagementPage() {
  return (
    <PermissionGuard permission="reports.financial">
      <FinancialManagementContent />
    </PermissionGuard>
  );
}

function FinancialManagementContent() {
  const [financeDash, setFinanceDash] = useState<any>(null);
  const [trialBalance, setTrialBalance] = useState<any>(null);
  const [profitLoss, setProfitLoss] = useState<any>(null);
  const [balanceSheet, setBalanceSheet] = useState<any>(null);
  const [cashFlow, setCashFlow] = useState<any>(null);
  const [taxData, setTaxData] = useState<any>(null);
  const [incomeData, setIncomeData] = useState<any>(null);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"dash" | "trial" | "pnl" | "bs" | "cashflow" | "income" | "gst">("dash");

  // Modals
  const [activeModal, setActiveModal] = useState<"income" | "tax" | null>(null);

  // Income Form
  const [incCategoryId, setIncCategoryId] = useState("");
  const [incAmount, setIncAmount] = useState("");
  const [incTaxAmount, setIncTaxAmount] = useState("0");
  const [incPaymentMethod, setIncPaymentMethod] = useState("Cash");
  const [incDesc, setIncDesc] = useState("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchFinancialData = useCallback(async () => {
    setLoading(true);
    try {
      const [fRes, tbRes, pnlRes, bsRes, cfRes, tRes, iRes] = await Promise.all([
        fetch("/api/dashboard/finance"),
        fetch("/api/reports/trial-balance"),
        fetch("/api/reports/profit-loss"),
        fetch("/api/reports/balance-sheet"),
        fetch("/api/reports/cash-flow"),
        fetch("/api/tax"),
        fetch("/api/income"),
      ]);

      if (fRes.ok) setFinanceDash(await fRes.json());
      if (tbRes.ok) setTrialBalance(await tbRes.json());
      if (pnlRes.ok) setProfitLoss(await pnlRes.json());
      if (bsRes.ok) setBalanceSheet(await bsRes.json());
      if (cfRes.ok) setCashFlow(await cfRes.json());
      if (tRes.ok) setTaxData(await tRes.json());
      if (iRes.ok) {
        const iData = await iRes.json();
        setIncomeData(iData);
        if (iData.categories?.length > 0 && !incCategoryId) {
          setIncCategoryId(iData.categories[0].id);
        }
      }
    } catch (err: any) {
      console.error("Fetch Financial Data Error:", err);
    } finally {
      setLoading(false);
    }
  }, [incCategoryId]);

  useEffect(() => {
    fetchFinancialData();
  }, [fetchFinancialData]);

  const handleRecordIncomeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(incAmount);
    const tax = parseFloat(incTaxAmount) || 0;
    if (isNaN(amt) || amt <= 0) return triggerToast("Income amount must be positive", "error");

    try {
      const res = await fetch("/api/income", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryId: incCategoryId,
          paymentMethod: incPaymentMethod,
          amount: amt,
          taxAmount: tax,
          description: incDesc.trim() || undefined,
        }),
      });

      if (!res.ok) throw new Error("Failed to record income");
      triggerToast("Income recorded & posted to General Ledger!", "success");
      setActiveModal(null);
      fetchFinancialData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = (type: string) => {
    if (type === "gstr1") window.open("/api/reports/gst?type=gstr1&format=csv", "_blank");
    else window.open("/api/expenses/reports?type=register&format=csv", "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Financial Statements & Tax Filing</>} subtitle={<>Trial Balance, Profit & Loss, Balance Sheet, Cash Flow, Income Management, and GSTR-1 / GSTR-3B GST returns.</>}>
          <button
              onClick={fetchFinancialData}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh</span>
            </button><button
              onClick={() => handleExportCsv("gstr1")}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Export GSTR-1 CSV</span>
            </button><CanDo permission="income.create">
              <button
                onClick={() => setActiveModal("income")}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Record Income</span>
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


        {/* Overview Dashboard Widgets */}
        {financeDash && (
          <div className="bm-cards grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
              <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Monthly Revenue</span>
              <div className="text-xl font-black text-white font-mono">{currencySymbol}{financeDash.profitability.monthlyRevenue.toFixed(2)}</div>
              <p className="text-[9px] text-slate-400 font-semibold">Net Sales Subtotal</p>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 space-y-1 shadow-2xs">
              <span className="block text-[10px] font-black uppercase text-emerald-800 tracking-wider">Gross Profit</span>
              <div className="text-xl font-black text-emerald-950 font-mono">{currencySymbol}{financeDash.profitability.grossProfit.toFixed(2)}</div>
              <p className="text-[9px] text-emerald-800 font-bold">Revenue - COGS</p>
            </div>

            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-1 shadow-2xs">
              <span className="block text-[10px] font-black uppercase text-indigo-800 tracking-wider">Net Profit</span>
              <div className="text-xl font-black text-indigo-950 font-mono">{currencySymbol}{financeDash.profitability.netProfit.toFixed(2)}</div>
              <p className="text-[9px] text-indigo-800 font-bold">Bottom-line Earnings</p>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
              <span className="block text-[10px] font-black uppercase text-amber-900 tracking-wider">Working Capital</span>
              <div className="text-xl font-black text-amber-950 font-mono">{currencySymbol}{financeDash.workingCapital.workingCapital.toFixed(2)}</div>
              <p className="text-[9px] text-amber-800 font-semibold">Liquidity + Current Assets</p>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
              <span className="block text-[10px] font-black uppercase text-rose-800 tracking-wider">Net GST Payable</span>
              <div className="text-xl font-black text-rose-950 font-mono">{currencySymbol}{financeDash.tax.gstPayable.toFixed(2)}</div>
              <p className="text-[9px] text-rose-800 font-bold">Output - Input GST</p>
            </div>

            <div className="bg-slate-100 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
              <span className="block text-[10px] font-black uppercase text-slate-600 tracking-wider">Total Liquidity</span>
              <div className="text-xl font-black text-slate-900 font-mono">{currencySymbol}{financeDash.liquidity.totalLiquidity.toFixed(2)}</div>
              <p className="text-[9px] text-slate-600 font-semibold">Cash + Bank Funds</p>
            </div>
          </div>
        )}

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 overflow-x-auto">
          <button
            onClick={() => setActiveTab("dash")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "dash" ? "bg-slate-900 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Financial Dashboard
          </button>

          <button
            onClick={() => setActiveTab("pnl")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "pnl" ? "bg-violet-600 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Profit & Loss Statement
          </button>

          <button
            onClick={() => setActiveTab("bs")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "bs" ? "bg-indigo-600 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Balance Sheet
          </button>

          <button
            onClick={() => setActiveTab("trial")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "trial" ? "bg-slate-800 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Trial Balance
          </button>

          <button
            onClick={() => setActiveTab("cashflow")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "cashflow" ? "bg-blue-600 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Cash Flow Statement
          </button>

          <button
            onClick={() => setActiveTab("income")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "income" ? "bg-amber-600 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Other Income
          </button>

          <button
            onClick={() => setActiveTab("gst")}
            className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer ${
              activeTab === "gst" ? "bg-rose-600 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            GST & Tax Filing
          </button>
        </div>

        {/* ── TAB: PROFIT & LOSS STATEMENT ────────────────────────────────── */}
        {activeTab === "pnl" && profitLoss && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-6 shadow-2xs">
            <div className="flex items-center justify-between border-b pb-4 border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <TrendingUp size={20} className="text-emerald-600" />
                  <span>Profit & Loss Statement (Income Statement)</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Calculated from posted General Ledger transactions across sales, purchases, expenses & incomes.</p>
              </div>

              <span className="px-3 py-1 bg-emerald-100 text-emerald-900 rounded-full text-xs font-black">
                Net Margin: {profitLoss.summary.netMarginPercentage}%
              </span>
            </div>

            <div className="space-y-3 font-mono text-xs">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <span className="font-bold text-slate-900">Sales Revenue (Subtotal)</span>
                <span className="font-black text-slate-900">{currencySymbol}{profitLoss.summary.salesRevenue.toFixed(2)}</span>
              </div>

              <div className="flex justify-between py-2 border-b border-slate-100 text-rose-700">
                <span className="font-bold">Less: Cost of Goods Sold (COGS)</span>
                <span className="font-bold">({currencySymbol}{profitLoss.summary.cogs.toFixed(2)})</span>
              </div>

              <div className="flex justify-between py-2.5 bg-emerald-50 px-4 rounded-xl text-emerald-950 font-black text-sm">
                <span>Gross Profit</span>
                <span>{currencySymbol}{profitLoss.summary.grossProfit.toFixed(2)}</span>
              </div>

              <div className="flex justify-between py-2 border-b border-slate-100 text-amber-900">
                <span className="font-bold">Less: Operating Expenses</span>
                <span className="font-bold">({currencySymbol}{profitLoss.summary.operatingExpenses.toFixed(2)})</span>
              </div>

              <div className="flex justify-between py-2 border-b border-slate-100 text-emerald-800">
                <span className="font-bold">Add: Other Operating Income</span>
                <span className="font-bold">{currencySymbol}{profitLoss.summary.otherIncome.toFixed(2)}</span>
              </div>

              <div className="flex justify-between py-3 bg-slate-900 text-white px-5 rounded-2xl font-black text-base">
                <span>Net Earnings / Profit</span>
                <span>{currencySymbol}{profitLoss.summary.netProfit.toFixed(2)}</span>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: BALANCE SHEET ──────────────────────────────────────────── */}
        {activeTab === "bs" && balanceSheet && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* ASSETS */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-2xs">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2 border-b pb-3 border-slate-100">
                <Scale size={20} className="text-emerald-600" />
                <span>Assets</span>
              </h3>

              <div className="space-y-2 text-xs font-mono">
                <div className="font-bold text-slate-500 uppercase text-[10px]">Current Assets</div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Cash Accounts</span>
                  <span>{currencySymbol}{balanceSheet.assets.currentAssets.cash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Bank Accounts</span>
                  <span>{currencySymbol}{balanceSheet.assets.currentAssets.bank.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Accounts Receivable</span>
                  <span>{currencySymbol}{balanceSheet.assets.currentAssets.accountsReceivable.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Inventory Valuation</span>
                  <span>{currencySymbol}{balanceSheet.assets.currentAssets.inventoryValue.toFixed(2)}</span>
                </div>

                <div className="flex justify-between py-2 border-t font-bold text-slate-900">
                  <span>Total Current Assets</span>
                  <span>{currencySymbol}{balanceSheet.assets.currentAssets.totalCurrentAssets.toFixed(2)}</span>
                </div>

                <div className="font-bold text-slate-500 uppercase text-[10px] pt-2">Fixed Assets</div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Equipment & Store Facilities</span>
                  <span>{currencySymbol}{balanceSheet.assets.fixedAssets.toFixed(2)}</span>
                </div>

                <div className="flex justify-between py-3 bg-emerald-50 px-4 rounded-xl text-emerald-950 font-black text-sm pt-3">
                  <span>Total Assets</span>
                  <span>{currencySymbol}{balanceSheet.assets.totalAssets.toFixed(2)}</span>
                </div>
              </div>
            </div>

            {/* LIABILITIES & EQUITY */}
            <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-2xs">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2 border-b pb-3 border-slate-100">
                <ShieldCheck size={20} className="text-indigo-600" />
                <span>Liabilities & Equity</span>
              </h3>

              <div className="space-y-2 text-xs font-mono">
                <div className="font-bold text-slate-500 uppercase text-[10px]">Liabilities</div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Accounts Payable (Suppliers)</span>
                  <span>{currencySymbol}{balanceSheet.liabilities.currentLiabilities.accountsPayable.toFixed(2)}</span>
                </div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Long Term Credit Facilities</span>
                  <span>{currencySymbol}{balanceSheet.liabilities.longTermLiabilities.toFixed(2)}</span>
                </div>

                <div className="flex justify-between py-2 border-t font-bold text-slate-900">
                  <span>Total Liabilities</span>
                  <span>{currencySymbol}{balanceSheet.liabilities.totalLiabilities.toFixed(2)}</span>
                </div>

                <div className="font-bold text-slate-500 uppercase text-[10px] pt-2">Owner's Equity</div>
                <div className="flex justify-between py-1 text-slate-700">
                  <span>Retained Earnings & Reserves</span>
                  <span>{currencySymbol}{balanceSheet.equity.retainedEarnings.toFixed(2)}</span>
                </div>

                <div className="flex justify-between py-3 bg-indigo-50 px-4 rounded-xl text-indigo-950 font-black text-sm pt-3">
                  <span>Total Liabilities & Equity</span>
                  <span>{currencySymbol}{balanceSheet.equity.totalLiabilitiesAndEquity.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB: TRIAL BALANCE ──────────────────────────────────────────── */}
        {activeTab === "trial" && trialBalance && (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 space-y-4 shadow-2xs">
            <div className="flex items-center justify-between border-b pb-3 border-slate-100">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Scale size={20} className="text-slate-900" />
                  <span>Trial Balance</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Verification that cumulative Total Debit equals Total Credit.</p>
              </div>

              <div className={`px-4 py-1.5 rounded-full text-xs font-black flex items-center gap-2 ${
                trialBalance.isBalanced ? "bg-emerald-100 text-emerald-900 border border-emerald-300" : "bg-rose-100 text-rose-900 border border-rose-300"
              }`}>
                {trialBalance.isBalanced ? <CheckCircle2 size={16} className="text-emerald-600" /> : <AlertTriangle size={16} className="text-rose-600" />}
                <span>{trialBalance.isBalanced ? "Trial Balance BALANCED (Debit = Credit)" : "UNBALANCED DIFFERENCE"}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                    <th className="p-3">Code</th>
                    <th className="p-3">Account Name</th>
                    <th className="p-3">Type</th>
                    <th className="p-3 text-right">Debit (₹)</th>
                    <th className="p-3 text-right">Credit (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono font-medium">
                  {trialBalance.accounts.map((acc: any) => (
                    <tr key={acc.id} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">{acc.accountCode}</td>
                      <td className="p-3 font-extrabold text-slate-800">{acc.accountName}</td>
                      <td className="p-3 font-sans text-slate-500">{acc.accountType}</td>
                      <td className="p-3 text-right font-bold text-slate-900">{acc.debit > 0 ? acc.debit.toFixed(2) : "—"}</td>
                      <td className="p-3 text-right font-bold text-slate-900">{acc.credit > 0 ? acc.credit.toFixed(2) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white font-mono font-black text-sm">
                    <td colSpan={3} className="p-4 text-right uppercase">Grand Total</td>
                    <td className="p-4 text-right">{currencySymbol}{trialBalance.totalDebit.toFixed(2)}</td>
                    <td className="p-4 text-right">{currencySymbol}{trialBalance.totalCredit.toFixed(2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}

        {/* ── MODAL: RECORD INCOME ────────────────────────────────────────── */}
        {activeModal === "income" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <TrendingUp size={20} className="text-emerald-600" />
                  <span>Record Other Operating Income</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleRecordIncomeSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Income Category *</label>
                  <select
                    value={incCategoryId}
                    onChange={(e) => setIncCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    {incomeData?.categories?.map((c: any) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Payment Method *</label>
                    <select
                      value={incPaymentMethod}
                      onChange={(e) => setIncPaymentMethod(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Cash">Cash</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="UPI">UPI</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Income Amount *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={incAmount}
                      onChange={(e) => setIncAmount(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-emerald-800 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Description / Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Income details or reference..."
                    value={incDesc}
                    onChange={(e) => setIncDesc(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-900 text-[11px] font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>Incomes automatically increment cash/bank balances and post to General Ledger (Credit 4200).</span>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Confirm & Record Income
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
