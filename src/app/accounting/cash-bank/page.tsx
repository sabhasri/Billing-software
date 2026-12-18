"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import AccountingModuleTabs from "@/components/AccountingModuleTabs";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  Landmark,
  Wallet,
  Plus,
  ArrowRightLeft,
  Download,
  RefreshCw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  X,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Building2,
  FileSpreadsheet,
  Layers,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  ShieldCheck,
  Calendar,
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

interface CashAccount {
  id: string;
  cashDrawerName: string;
  location: string;
  openingBalance: number;
  currentBalance: number;
  currency: string;
  isDefault: boolean;
  status: string;
  lastClosedAt?: string | null;
}

interface BankAccount {
  id: string;
  accountName: string;
  bankName: string;
  branchName: string;
  accountNumber: string;
  ifscCode: string;
  swiftCode: string;
  accountType: string;
  openingBalance: number;
  currentBalance: number;
  currency: string;
  isDefault: boolean;
  status: string;
  lastReconciledAt?: string | null;
}

interface TransferItem {
  id: string;
  transferNumber: string;
  fromAccountType: string;
  toAccountType: string;
  amount: number;
  status: string;
  transferDate: string;
  createdBy: string;
}

interface TransactionItem {
  id: string;
  transactionNumber: string;
  transactionType: string;
  amount: number;
  description: string;
  performedBy: string;
  createdAt: string;
}

export default function CashAndBankPage() {
  return (
    <PermissionGuard permission="cash.view">
      <CashAndBankContent />
    </PermissionGuard>
  );
}

function CashAndBankContent() {
  const [cashSummary, setCashSummary] = useState({ totalCashBalance: 0, drawersCount: 0 });
  const [bankSummary, setBankSummary] = useState({ totalBankBalance: 0, accountsCount: 0 });

  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [recentTransfers, setRecentTransfers] = useState<TransferItem[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<TransactionItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"drawers" | "banks" | "transfers">("drawers");

  // Modals
  const [activeModal, setActiveModal] = useState<"addCash" | "addBank" | "transfer" | "transaction" | "reconcile" | "closing" | null>(null);

  // Form States
  const [cashDrawerName, setCashDrawerName] = useState("");
  const [cashLocation, setCashLocation] = useState("");
  const [cashOpeningBal, setCashOpeningBal] = useState("0");
  const [cashIsDefault, setCashIsDefault] = useState(false);

  const [bankAccName, setBankAccName] = useState("");
  const [bankNameInput, setBankNameInput] = useState("");
  const [bankBranchInput, setBankBranchInput] = useState("");
  const [bankAccNoInput, setBankAccNoInput] = useState("");
  const [bankIfscInput, setBankIfscInput] = useState("");
  const [bankTypeInput, setBankTypeInput] = useState("Checking");
  const [bankOpeningBal, setBankOpeningBal] = useState("0");
  const [bankIsDefault, setBankIsDefault] = useState(false);

  // Transfer Form State
  const [trfFromType, setTrfFromType] = useState<"Cash" | "Bank">("Cash");
  const [trfFromId, setTrfFromId] = useState("");
  const [trfToType, setTrfToType] = useState<"Cash" | "Bank">("Bank");
  const [trfToId, setTrfToId] = useState("");
  const [trfAmount, setTrfAmount] = useState("");
  const [trfRefNo, setTrfRefNo] = useState("");
  const [trfRemarks, setTrfRemarks] = useState("");

  // Transaction Form State
  const [txAccountType, setTxAccountType] = useState<"Cash Drawer" | "Bank Account">("Cash Drawer");
  const [txAccountId, setTxAccountId] = useState("");
  const [txType, setTxType] = useState<"Cash In" | "Cash Out" | "Deposit" | "Withdrawal" | "Expense Payment">("Cash In");
  const [txAmount, setTxAmount] = useState("");
  const [txDesc, setTxDesc] = useState("");

  // Reconciliation Form State
  const [recBankId, setRecBankId] = useState("");
  const [recDate, setRecDate] = useState(new Date().toISOString().split("T")[0]);
  const [recStatementBal, setRecStatementBal] = useState("");
  const [recRemarks, setRecRemarks] = useState("");

  // Closing Form State
  const [clsCashId, setClsCashId] = useState("");
  const [clsActualCash, setClsActualCash] = useState("");
  const [clsNotes, setClsNotes] = useState("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchCashAndBankData = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, bRes] = await Promise.all([fetch("/api/cash"), fetch("/api/banks")]);

      if (cRes.ok) {
        const cData = await cRes.json();
        setCashAccounts(cData.cashAccounts || []);
        setCashSummary(cData.summary || { totalCashBalance: 0, drawersCount: 0 });
        setRecentTransactions(cData.recentTransactions || []);
        if (cData.cashAccounts?.length > 0 && !trfFromId) setTrfFromId(cData.cashAccounts[0].id);
        if (cData.cashAccounts?.length > 0 && !txAccountId) setTxAccountId(cData.cashAccounts[0].id);
        if (cData.cashAccounts?.length > 0 && !clsCashId) setClsCashId(cData.cashAccounts[0].id);
      }

      if (bRes.ok) {
        const bData = await bRes.json();
        setBankAccounts(bData.bankAccounts || []);
        setBankSummary(bData.summary || { totalBankBalance: 0, accountsCount: 0 });
        setRecentTransfers(bData.recentTransfers || []);
        if (bData.bankAccounts?.length > 0 && !trfToId) setTrfToId(bData.bankAccounts[0].id);
        if (bData.bankAccounts?.length > 0 && !recBankId) setRecBankId(bData.bankAccounts[0].id);
      }
    } catch (err: any) {
      console.error("Fetch Cash & Bank Error:", err);
    } finally {
      setLoading(false);
    }
  }, [trfFromId, trfToId, txAccountId, recBankId, clsCashId]);

  useEffect(() => {
    fetchCashAndBankData();
  }, [fetchCashAndBankData]);

  // Handlers
  const handleAddCashSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cashDrawerName.trim()) return triggerToast("Drawer name is required", "error");

    try {
      const res = await fetch("/api/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cashDrawerName: cashDrawerName.trim(),
          location: cashLocation.trim() || undefined,
          openingBalance: parseFloat(cashOpeningBal) || 0,
          isDefault: cashIsDefault,
        }),
      });

      if (!res.ok) throw new Error("Failed to create cash account");
      triggerToast("Cash drawer created successfully!", "success");
      setActiveModal(null);
      fetchCashAndBankData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleAddBankSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankAccName.trim() || !bankNameInput.trim() || !bankAccNoInput.trim()) {
      return triggerToast("Account Name, Bank Name & Number are required", "error");
    }

    try {
      const res = await fetch("/api/banks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountName: bankAccName.trim(),
          bankName: bankNameInput.trim(),
          branchName: bankBranchInput.trim() || undefined,
          accountNumber: bankAccNoInput.trim(),
          ifscCode: bankIfscInput.trim() || undefined,
          accountType: bankTypeInput,
          openingBalance: parseFloat(bankOpeningBal) || 0,
          isDefault: bankIsDefault,
        }),
      });

      if (!res.ok) throw new Error("Failed to create bank account");
      triggerToast("Bank account created successfully!", "success");
      setActiveModal(null);
      fetchCashAndBankData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(trfAmount);
    if (isNaN(amt) || amt <= 0) return triggerToast("Transfer amount must be positive", "error");

    try {
      const res = await fetch("/api/bank/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fromAccountType: trfFromType,
          fromAccountId: trfFromId,
          toAccountType: trfToType,
          toAccountId: trfToId,
          amount: amt,
          referenceNumber: trfRefNo.trim() || undefined,
          remarks: trfRemarks.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to execute fund transfer");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchCashAndBankData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleTransactionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(txAmount);
    if (isNaN(amt) || amt <= 0) return triggerToast("Transaction amount must be positive", "error");

    try {
      const res = await fetch("/api/cash/transaction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountType: txAccountType,
          accountId: txAccountId,
          transactionType: txType,
          amount: amt,
          description: txDesc.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to process cash transaction");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchCashAndBankData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleReconciliationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const stmtBal = parseFloat(recStatementBal);
    if (isNaN(stmtBal)) return triggerToast("Statement balance is required", "error");

    try {
      const res = await fetch("/api/bank/reconcile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankAccountId: recBankId,
          statementDate: recDate,
          closingBalance: stmtBal,
          remarks: recRemarks.trim() || undefined,
        }),
      });

      if (!res.ok) throw new Error("Failed to perform bank reconciliation");
      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchCashAndBankData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleClosingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const actCash = parseFloat(clsActualCash);
    if (isNaN(actCash) || actCash < 0) return triggerToast("Actual cash count is required", "error");

    try {
      const res = await fetch("/api/cash/closing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cashAccountId: clsCashId,
          actualCash: actCash,
          notes: clsNotes.trim() || undefined,
        }),
      });

      if (!res.ok) throw new Error("Failed to execute cash closing");
      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      fetchCashAndBankData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const grandTotalLiquidity = cashSummary.totalCashBalance + bankSummary.totalBankBalance;

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Cash & Bank Management</>} subtitle="Multi-drawer cash tracking, bank accounts, inter-account transfers, statement reconciliation, shift closing, and GL synchronization.">
          <button
              onClick={fetchCashAndBankData}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh</span>
            </button><CanDo permission="banks.transfer">
              <button
                onClick={() => setActiveModal("transfer")}
                className="px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-xl text-xs font-black flex items-center gap-1.5 border border-indigo-200 transition-colors cursor-pointer"
              >
                <ArrowRightLeft size={15} />
                <span>Fund Transfer</span>
              </button>
            </CanDo><CanDo permission="cash.manage">
              <button
                onClick={() => setActiveModal("transaction")}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-xs font-black flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
              >
                <DollarSign size={15} />
                <span>Cash Transaction</span>
              </button>
            </CanDo><CanDo permission="cash.manage">
              <button
                onClick={() => setActiveModal("addCash")}
                className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Plus size={15} />
                <span>Add Cash Drawer</span>
              </button>
            </CanDo><CanDo permission="banks.manage">
              <button
                onClick={() => setActiveModal("addBank")}
                className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-md cursor-pointer"
              >
                <Plus size={15} />
                <span>Add Bank Account</span>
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
            <div className="flex items-center justify-between text-xs text-slate-400 font-bold uppercase tracking-wider">
              <span>Total Available Liquidity</span>
              <ShieldCheck size={18} className="text-emerald-400" />
            </div>
            <div className="text-2xl font-black text-white font-mono">{currencySymbol}{grandTotalLiquidity.toFixed(2)}</div>
            <p className="text-[10px] text-slate-400 font-semibold">Combined Cash Drawers + Bank Accounts</p>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-5 space-y-2 shadow-xs">
            <div className="flex items-center justify-between text-xs text-emerald-900 font-extrabold uppercase tracking-wider">
              <span>Total Cash Balance</span>
              <Wallet size={18} className="text-emerald-600" />
            </div>
            <div className="text-2xl font-black text-emerald-950 font-mono">{currencySymbol}{cashSummary.totalCashBalance.toFixed(2)}</div>
            <p className="text-[10px] text-emerald-800 font-bold">{cashSummary.drawersCount} Active Cash Drawers</p>
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-3xl p-5 space-y-2 shadow-xs">
            <div className="flex items-center justify-between text-xs text-indigo-900 font-extrabold uppercase tracking-wider">
              <span>Total Bank Balance</span>
              <Landmark size={18} className="text-indigo-600" />
            </div>
            <div className="text-2xl font-black text-indigo-950 font-mono">{currencySymbol}{bankSummary.totalBankBalance.toFixed(2)}</div>
            <p className="text-[10px] text-indigo-800 font-bold">{bankSummary.accountsCount} Bank Accounts Registered</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("drawers")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === "drawers" ? "bg-violet-600 text-white shadow-md shadow-violet-600/20" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Cash Drawers ({cashAccounts.length})
            </button>

            <button
              onClick={() => setActiveTab("banks")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === "banks" ? "bg-slate-900 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Bank Accounts ({bankAccounts.length})
            </button>

            <button
              onClick={() => setActiveTab("transfers")}
              className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === "transfers" ? "bg-indigo-600 text-white shadow-md" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Transfers & Transactions
            </button>
          </div>

          <div className="flex items-center gap-2">
            <CanDo permission="banks.reconcile">
              <button
                onClick={() => setActiveModal("reconcile")}
                className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 rounded-lg text-xs font-bold border border-indigo-200 cursor-pointer"
              >
                Reconcile Statement
              </button>
            </CanDo>

            <CanDo permission="cash.close">
              <button
                onClick={() => setActiveModal("closing")}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold border border-slate-200 cursor-pointer"
              >
                Cash Closing / Shift Count
              </button>
            </CanDo>
          </div>
        </div>

        {/* ── TAB 1: CASH DRAWERS TABLE ───────────────────────────────────── */}
        {activeTab === "drawers" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-xs flex items-center gap-2 uppercase tracking-wider">
                <Wallet size={16} className="text-emerald-600" />
                <span>Registered Cash Drawers & Counter Safes</span>
              </h3>
            </div>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                  <th className="py-3 px-4">Cash Drawer Name</th>
                  <th className="py-3 px-4">Location</th>
                  <th className="py-3 px-4 text-right">Opening Balance</th>
                  <th className="py-3 px-4 text-right">Current Balance</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Last Shift Closing</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {cashAccounts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 font-black text-slate-900 flex items-center gap-2">
                      <span>{c.cashDrawerName}</span>
                      {c.isDefault && <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[9px] font-black rounded-full">Default</span>}
                    </td>

                    <td className="py-3.5 px-4 text-slate-600 font-semibold">{c.location}</td>

                    <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                      {currencySymbol}{c.openingBalance.toFixed(2)}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900 text-sm">
                      {currencySymbol}{c.currentBalance.toFixed(2)}
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span className="px-2.5 py-1 bg-emerald-100 text-emerald-900 rounded-full text-[10px] font-bold">
                        {c.status}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center font-mono text-slate-500 text-[11px]">
                      {c.lastClosedAt ? new Date(c.lastClosedAt).toLocaleString() : "—"}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => { setClsCashId(c.id); setActiveModal("closing"); }}
                        className="px-2.5 py-1 bg-slate-900 text-white rounded-lg text-[10px] font-bold hover:bg-slate-800 cursor-pointer"
                      >
                        Shift Count
                      </button>
                    </td>
                  </tr>
                ))}

                {cashAccounts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">
                      No cash drawers registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ── TAB 2: BANK ACCOUNTS TABLE ──────────────────────────────────── */}
        {activeTab === "banks" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-black text-slate-900 text-xs flex items-center gap-2 uppercase tracking-wider">
                <Landmark size={16} className="text-indigo-600" />
                <span>Commercial Bank Accounts & Online Wallets</span>
              </h3>
            </div>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                  <th className="py-3 px-4">Account Name & Bank</th>
                  <th className="py-3 px-4">Account Number</th>
                  <th className="py-3 px-4">Type & IFSC</th>
                  <th className="py-3 px-4 text-right">Opening Balance</th>
                  <th className="py-3 px-4 text-right">Current Balance</th>
                  <th className="py-3 px-4 text-center">Last Reconciled</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {bankAccounts.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-black text-slate-900 text-xs">{b.accountName}</div>
                      <div className="text-[10px] text-slate-500 font-extrabold">{b.bankName} {b.branchName !== "—" ? `(${b.branchName})` : ""}</div>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-bold text-slate-800">{b.accountNumber}</td>

                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-700">{b.accountType}</div>
                      <div className="font-mono text-[10px] text-slate-400">{b.ifscCode}</div>
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono text-slate-600">
                      {currencySymbol}{b.openingBalance.toFixed(2)}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono font-black text-slate-900 text-sm">
                      {currencySymbol}{b.currentBalance.toFixed(2)}
                    </td>

                    <td className="py-3.5 px-4 text-center font-mono text-slate-500 text-[11px]">
                      {b.lastReconciledAt || "Not Reconciled"}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => { setRecBankId(b.id); setActiveModal("reconcile"); }}
                        className="px-2.5 py-1 bg-indigo-600 text-white rounded-lg text-[10px] font-bold hover:bg-indigo-700 cursor-pointer"
                      >
                        Reconcile
                      </button>
                    </td>
                  </tr>
                ))}

                {bankAccounts.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">
                      No bank accounts registered yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* ── TAB 3: TRANSFERS & TRANSACTIONS ─────────────────────────────── */}
        {activeTab === "transfers" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Recent Transfers */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <h3 className="font-black text-slate-900 text-xs flex items-center gap-2 uppercase tracking-wider border-b pb-2 border-slate-100">
                <ArrowRightLeft size={16} className="text-indigo-600" />
                <span>Inter-Account Fund Transfers</span>
              </h3>

              <div className="space-y-2 overflow-y-auto max-h-80">
                {recentTransfers.map((t) => (
                  <div key={t.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{t.transferNumber}</div>
                      <div className="text-[10px] text-slate-500 font-semibold">
                        {t.fromAccountType} ➔ {t.toAccountType} ({t.transferDate})
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-black text-indigo-900 text-sm">{currencySymbol}{t.amount.toFixed(2)}</div>
                      <span className="text-[9px] px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold rounded-full">{t.status}</span>
                    </div>
                  </div>
                ))}

                {recentTransfers.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No transfers recorded.</p>}
              </div>
            </div>

            {/* Recent Cash Transactions */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <h3 className="font-black text-slate-900 text-xs flex items-center gap-2 uppercase tracking-wider border-b pb-2 border-slate-100">
                <DollarSign size={16} className="text-emerald-600" />
                <span>Recent Cash & Bank Transactions</span>
              </h3>

              <div className="space-y-2 overflow-y-auto max-h-80">
                {recentTransactions.map((tx) => (
                  <div key={tx.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200/80 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-mono font-bold text-slate-900">{tx.transactionNumber}</div>
                      <div className="text-[10px] text-slate-500 font-semibold">{tx.transactionType} - {tx.description}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-black text-slate-900 text-sm">{currencySymbol}{tx.amount.toFixed(2)}</div>
                      <div className="text-[9px] text-slate-400 font-bold">{tx.performedBy}</div>
                    </div>
                  </div>
                ))}

                {recentTransactions.length === 0 && <p className="text-xs text-slate-400 text-center py-6">No transactions recorded.</p>}
              </div>
            </div>
          </div>
        )}

        {/* ── MODAL: ADD CASH DRAWER ──────────────────────────────────────── */}
        {activeModal === "addCash" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Wallet size={20} className="text-emerald-600" />
                  <span>Register Cash Drawer</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAddCashSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cash Drawer Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Main Counter Drawer #1"
                    value={cashDrawerName}
                    onChange={(e) => setCashDrawerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Location / Store Section</label>
                  <input
                    type="text"
                    placeholder="e.g. Ground Floor POS Counter"
                    value={cashLocation}
                    onChange={(e) => setCashLocation(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Opening Cash Balance *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={cashOpeningBal}
                    onChange={(e) => setCashOpeningBal(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-emerald-700"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox"
                    id="isDefaultCash"
                    checked={cashIsDefault}
                    onChange={(e) => setCashIsDefault(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-violet-500"
                  />
                  <label htmlFor="isDefaultCash" className="font-bold text-slate-700 text-xs">Set as Default Primary Cash Drawer</label>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Save Cash Drawer
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── MODAL: ADD BANK ACCOUNT ──────────────────────────────────────── */}
        {activeModal === "addBank" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Landmark size={20} className="text-slate-900" />
                  <span>Register Commercial Bank Account</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAddBankSubmit} className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Account Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. HDFC Main Operating"
                      value={bankAccName}
                      onChange={(e) => setBankAccName(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Bank Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. HDFC Bank"
                      value={bankNameInput}
                      onChange={(e) => setBankNameInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Account Number *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 501002345678"
                      value={bankAccNoInput}
                      onChange={(e) => setBankAccNoInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Branch Name</label>
                    <input
                      type="text"
                      placeholder="e.g. MG Road Branch"
                      value={bankBranchInput}
                      onChange={(e) => setBankBranchInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">IFSC / Swift Code</label>
                    <input
                      type="text"
                      placeholder="e.g. HDFC0000123"
                      value={bankIfscInput}
                      onChange={(e) => setBankIfscInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Account Type *</label>
                    <select
                      value={bankTypeInput}
                      onChange={(e) => setBankTypeInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                    >
                      <option value="Checking">Checking / Current</option>
                      <option value="Savings">Savings</option>
                      <option value="Overdraft">Overdraft Facility</option>
                      <option value="Wallet">Online Wallet</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Opening Bank Balance *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={bankOpeningBal}
                    onChange={(e) => setBankOpeningBal(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-slate-900"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Save Bank Account
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── MODAL: FUND TRANSFER ────────────────────────────────────────── */}
        {activeModal === "transfer" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <ArrowRightLeft size={20} className="text-indigo-600" />
                  <span>Execute Inter-Account Fund Transfer</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleTransferSubmit} className="space-y-3 text-xs">
                {/* Source Account */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">From Type</label>
                    <select
                      value={trfFromType}
                      onChange={(e) => setTrfFromType(e.target.value as any)}
                      className="w-full px-2.5 py-2 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                    >
                      <option value="Cash">Cash Drawer</option>
                      <option value="Bank">Bank Account</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">From Account *</label>
                    <select
                      value={trfFromId}
                      onChange={(e) => setTrfFromId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                    >
                      {trfFromType === "Cash"
                        ? cashAccounts.map((c) => <option key={c.id} value={c.id}>{c.cashDrawerName} (₹{c.currentBalance})</option>)
                        : bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.accountName} (₹{b.currentBalance})</option>)}
                    </select>
                  </div>
                </div>

                {/* Destination Account */}
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">To Type</label>
                    <select
                      value={trfToType}
                      onChange={(e) => setTrfToType(e.target.value as any)}
                      className="w-full px-2.5 py-2 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                    >
                      <option value="Bank">Bank Account</option>
                      <option value="Cash">Cash Drawer</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">To Account *</label>
                    <select
                      value={trfToId}
                      onChange={(e) => setTrfToId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                    >
                      {trfToType === "Bank"
                        ? bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.accountName} (₹{b.currentBalance})</option>)
                        : cashAccounts.map((c) => <option key={c.id} value={c.id}>{c.cashDrawerName} (₹{c.currentBalance})</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Transfer Amount *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={trfAmount}
                    onChange={(e) => setTrfAmount(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-indigo-900"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Reference / UTR Number</label>
                  <input
                    type="text"
                    placeholder="e.g. UTR-88776655"
                    value={trfRefNo}
                    onChange={(e) => setTrfRefNo(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-200 text-indigo-900 text-[11px] font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-indigo-600" />
                  <span>Transfers automatically update balances and post Contra entry to General Ledger.</span>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Execute Transfer
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── MODAL: STATEMENT RECONCILIATION ─────────────────────────────── */}
        {activeModal === "reconcile" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <ShieldCheck size={20} className="text-indigo-600" />
                  <span>Perform Bank Statement Reconciliation</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleReconciliationSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Select Bank Account *</label>
                  <select
                    value={recBankId}
                    onChange={(e) => setRecBankId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    {bankAccounts.map((b) => (
                      <option key={b.id} value={b.id}>{b.accountName} - {b.bankName} (System: ₹{b.currentBalance})</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Statement Date *</label>
                    <input
                      type="date"
                      required
                      value={recDate}
                      onChange={(e) => setRecDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Statement Closing Balance *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      value={recStatementBal}
                      onChange={(e) => setRecStatementBal(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Remarks / Discrepancy Notes</label>
                  <textarea
                    rows={2}
                    placeholder="Statement reconciliation notes..."
                    value={recRemarks}
                    onChange={(e) => setRecRemarks(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Complete Reconciliation
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── MODAL: CASH CLOSING / SHIFT COUNT ───────────────────────────── */}
        {activeModal === "closing" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Clock size={20} className="text-slate-900" />
                  <span>Perform Shift / Daily Cash Drawer Closing</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleClosingSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Select Cash Drawer *</label>
                  <select
                    value={clsCashId}
                    onChange={(e) => setClsCashId(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-bold cursor-pointer"
                  >
                    {cashAccounts.map((c) => (
                      <option key={c.id} value={c.id}>{c.cashDrawerName} (Expected System Cash: ₹{c.currentBalance})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Actual Physical Cash Counted *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={clsActualCash}
                    onChange={(e) => setClsActualCash(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl font-mono font-bold text-emerald-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Notes / Shortage or Overage Reason</label>
                  <textarea
                    rows={2}
                    placeholder="Closing notes..."
                    value={clsNotes}
                    onChange={(e) => setClsNotes(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Confirm & Close Shift Drawer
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
