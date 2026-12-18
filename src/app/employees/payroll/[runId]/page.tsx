"use client";

import React, { useState, useEffect, useMemo, use } from "react";
import { useRouter } from "next/navigation";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import {
  Wallet,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  X,
  Lock,
  Send,
  Banknote,
  MessageCircle,
  Smartphone,
  Mail,
  RefreshCw,
} from "lucide-react";

interface Payslip {
  id: string;
  userId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  daysInMonth: number;
  daysPresent: number;
  daysAbsent: number;
  paidLeaveDays: number;
  grossEarnings: number;
  totalDeductions: number;
  netSalary: number;
  status: "Draft" | "Finalized" | "Paid";
  paymentMode: string | null;
  paymentReference: string | null;
  paidAt: string | null;
}

interface RunDetail {
  id: string;
  month: number;
  year: number;
  status: "Draft" | "Processing" | "Finalized" | "Paid";
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  processedByName: string | null;
  payslips: Payslip[];
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const STATUS_STYLES: Record<string, string> = {
  Draft: "bg-slate-100 text-slate-600 border-slate-300",
  Finalized: "bg-blue-50 text-blue-700 border-blue-200",
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export default function PayrollRunDetailPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = use(params);
  const router = useRouter();

  const [run, setRun] = useState<RunDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [finalizing, setFinalizing] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [payModal, setPayModal] = useState<Payslip | null>(null);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "Bank">("Bank");
  const [paymentReference, setPaymentReference] = useState("");
  const [payError, setPayError] = useState("");
  const [paying, setPaying] = useState(false);

  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sendMenuFor, setSendMenuFor] = useState<string | null>(null);

  useEffect(() => {
    fetchRun();
  }, [runId]);

  const fetchRun = async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await fetch(`/api/payroll/runs/${runId}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || "Failed to load payroll run");
        return;
      }
      setRun(data);
    } catch (err) {
      console.error("Error fetching payroll run:", err);
      setErrorMessage("An unexpected error occurred while loading the payroll run.");
    } finally {
      setLoading(false);
    }
  };

  const handleFinalize = async () => {
    if (!confirm("Finalize this payroll run? This locks all payslips and posts a voucher to the General Ledger. This cannot be undone.")) return;
    setFinalizing(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/payroll/runs/${runId}/finalize`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to finalize payroll run");
      setBanner({ type: "success", message: data.message });
      await fetchRun();
    } catch (err: any) {
      setBanner({ type: "error", message: err.message || "Failed to finalize payroll run." });
    } finally {
      setFinalizing(false);
    }
  };

  const openPayModal = (p: Payslip) => {
    setPayModal(p);
    setPaymentMode("Bank");
    setPaymentReference("");
    setPayError("");
  };

  const handleMarkPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModal) return;
    setPayError("");
    setPaying(true);
    try {
      const res = await fetch(`/api/payroll/payslips/${payModal.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMode, paymentReference: paymentReference || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to mark payslip as paid");
      setPayModal(null);
      await fetchRun();
    } catch (err: any) {
      setPayError(err.message || "Failed to mark payslip as paid.");
    } finally {
      setPaying(false);
    }
  };

  const handleSend = async (payslipId: string, channel: "WHATSAPP" | "SMS" | "EMAIL") => {
    setSendingId(payslipId);
    setSendMenuFor(null);
    setBanner(null);
    try {
      const res = await fetch(`/api/payroll/payslips/${payslipId}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to send payslip via ${channel}`);
      setBanner({ type: "success", message: data.message });
    } catch (err: any) {
      setBanner({ type: "error", message: err.message || "Failed to send payslip." });
    } finally {
      setSendingId(null);
    }
  };

  const allPaid = useMemo(() => run?.payslips.every((p) => p.status === "Paid") ?? false, [run]);

  if (loading) {
    return (
      <SidebarLayout title="Payroll Run">
        <div className="p-8 text-center text-slate-400 text-sm">Loading payroll run...</div>
      </SidebarLayout>
    );
  }

  if (errorMessage || !run) {
    return (
      <SidebarLayout title="Payroll Run">
        <div className="p-8 max-w-3xl mx-auto">
          <button onClick={() => router.push("/employees/payroll")} className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 mb-4 cursor-pointer">
            <ArrowLeft size={14} /> Back to Payroll
          </button>
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{errorMessage || "Payroll run not found."}</span>
          </div>
        </div>
      </SidebarLayout>
    );
  }

  return (
    <SidebarLayout title="Payroll Run">
      <div className="bm-page">
        <PageHeader
          title={<>{MONTH_NAMES[run.month - 1]} {run.year} Payroll</>}
          subtitle={<div className="flex items-center gap-2 mt-0.5">
              <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border w-max ${STATUS_STYLES[run.status] || STATUS_STYLES.Draft}`}>
                {run.status}
              </span>
              {run.processedByName && (
                <span className="text-slate-400 text-xs font-semibold">Processed by {run.processedByName}</span>
              )}
            </div>}
        >
          <button onClick={() => router.push("/employees/payroll")} className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1 cursor-pointer">
          <ArrowLeft size={14} /> Back to Payroll
        </button>
          {run.status === "Draft" && (
            <button
              onClick={handleFinalize}
              disabled={finalizing || run.payslips.length === 0}
              className="px-5 py-2.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-lg flex items-center gap-2 transition-all cursor-pointer shrink-0 disabled:opacity-50"
            >
              <Lock size={16} /> {finalizing ? "Finalizing..." : "Finalize to General Ledger"}
            </button>
          )}
        </PageHeader>
        <div className="bm-page-body font-sans">
        {banner && (
          <div
            className={`p-4 text-xs rounded-xl flex items-center justify-between shadow-sm border ${
              banner.type === "success" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-rose-50 border-rose-200 text-rose-700"
            }`}
          >
            <div className="flex items-center gap-2 font-bold">
              {banner.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{banner.message}</span>
            </div>
            <button onClick={() => setBanner(null)} className="cursor-pointer"><X size={14} /></button>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider">Gross Earnings</p>
            <h3 className="text-xl font-black text-slate-900 font-mono mt-1">₹{run.totalGross.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider">Total Deductions</p>
            <h3 className="text-xl font-black text-rose-600 font-mono mt-1">-₹{run.totalDeductions.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
            <p className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider">Net Payable</p>
            <h3 className="text-xl font-black text-emerald-700 font-mono mt-1">₹{run.totalNet.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</h3>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-extrabold uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Employee</th>
                  <th className="py-3.5 px-4">Days (P / A / L)</th>
                  <th className="py-3.5 px-4">Gross</th>
                  <th className="py-3.5 px-4">Deductions</th>
                  <th className="py-3.5 px-4">Net Salary</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                {run.payslips.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">No payslips in this run.</td>
                  </tr>
                ) : (
                  run.payslips.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200 text-[11px]">{p.employeeCode}</span>
                        <p className="font-bold text-slate-900 text-xs mt-0.5">{p.employeeName}</p>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        {p.daysPresent} / {p.daysAbsent} / {p.paidLeaveDays}
                        <span className="text-slate-400"> of {p.daysInMonth}</span>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">₹{p.grossEarnings.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="py-3.5 px-4 font-mono text-rose-600 font-bold">-₹{p.totalDeductions.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="py-3.5 px-4 font-mono font-black text-emerald-700 text-sm">₹{p.netSalary.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      <td className="py-3.5 px-4">
                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border w-max ${STATUS_STYLES[p.status] || STATUS_STYLES.Draft}`}>
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 relative">
                          {p.status === "Finalized" && (
                            <button
                              onClick={() => openPayModal(p)}
                              title="Mark Paid"
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-emerald-50 hover:text-emerald-600 transition-colors cursor-pointer"
                            >
                              <Banknote size={14} />
                            </button>
                          )}
                          {p.status !== "Draft" && (
                            <div className="relative">
                              <button
                                onClick={() => setSendMenuFor(sendMenuFor === p.id ? null : p.id)}
                                title="Send Payslip"
                                disabled={sendingId === p.id}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-blue-50 hover:text-blue-600 transition-colors cursor-pointer disabled:opacity-50"
                              >
                                {sendingId === p.id ? <RefreshCw size={14} className="animate-spin" /> : <Send size={14} />}
                              </button>
                              {sendMenuFor === p.id && (
                                <div className="absolute right-0 top-9 z-10 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 flex flex-col gap-1 w-40">
                                  <button onClick={() => handleSend(p.id, "WHATSAPP")} className="flex items-center gap-2 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-emerald-50 rounded-lg cursor-pointer">
                                    <MessageCircle size={13} className="text-emerald-600" /> WhatsApp
                                  </button>
                                  <button onClick={() => handleSend(p.id, "SMS")} className="flex items-center gap-2 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-blue-50 rounded-lg cursor-pointer">
                                    <Smartphone size={13} className="text-blue-600" /> SMS
                                  </button>
                                  <button onClick={() => handleSend(p.id, "EMAIL")} className="flex items-center gap-2 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-purple-50 rounded-lg cursor-pointer">
                                    <Mail size={13} className="text-purple-600" /> Email
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {allPaid && run.status === "Paid" && (
          <p className="text-center text-xs font-bold text-emerald-600">All payslips in this run have been paid.</p>
        )}

        {payModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-extrabold text-base flex items-center gap-2">
                    <Banknote size={18} className="text-emerald-400" /> Mark Salary Paid
                  </h3>
                  <p className="text-[11px] text-slate-400">{payModal.employeeName} - ₹{payModal.netSalary.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
                </div>
                <button onClick={() => setPayModal(null)} className="text-slate-400 hover:text-white transition-colors cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleMarkPaid} className="p-6 space-y-4">
                {payError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{payError}</span>
                  </div>
                )}

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Payment Mode</label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as "Cash" | "Bank")}
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="Bank">Bank Transfer</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Payment Reference (optional)</label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    placeholder="e.g. UTR / Transaction ID"
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-3">
                  <button type="button" onClick={() => setPayModal(null)} className="px-4 py-2 border border-slate-200 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-50 cursor-pointer">
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={paying}
                    className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md shadow-emerald-600/20 cursor-pointer flex items-center gap-2 disabled:opacity-60"
                  >
                    {paying ? "Saving..." : "Confirm Payment"}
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
