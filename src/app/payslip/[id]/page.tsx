"use client";

import React, { useEffect, useState, use } from "react";
import { useSearchParams } from "next/navigation";
import {
  Printer,
  Share2,
  ShieldCheck,
  Lock,
  Phone,
} from "lucide-react";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function fmtINR(n: number) {
  return "₹" + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function SecurePayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [slip, setSlip] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function loadPayslip() {
      if (!token) {
        setError("Security token missing. Access denied.");
        setLoading(false);
        return;
      }

      try {
        const res = await fetch(`/api/payslips/public/${id}?token=${encodeURIComponent(token)}`);
        if (!res.ok) {
          const json = await res.json();
          throw new Error(json.error || "Payslip not found or unauthorized");
        }
        const data = await res.json();
        setSlip(data);
      } catch (err: any) {
        setError(err.message || "Failed to load digital payslip");
      } finally {
        setLoading(false);
      }
    }
    loadPayslip();
  }, [id, token]);

  const handlePrint = () => window.print();

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: `Payslip ${MONTH_NAMES[slip?.month - 1]} ${slip?.year} - ${slip?.store.name}`,
        url: window.location.href,
      });
    } else {
      navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 font-sans text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-bold text-slate-400">Verifying secure payslip link...</p>
        </div>
      </div>
    );
  }

  if (error || !slip) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 font-sans text-white">
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 max-w-md w-full text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
            <Lock size={28} />
          </div>
          <h2 className="text-lg font-black text-white">Access Denied</h2>
          <p className="text-xs text-slate-400 font-medium leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  const periodLabel = `${MONTH_NAMES[slip.month - 1]} ${slip.year}`;

  return (
    <div className="min-h-screen bg-slate-950 py-8 px-4 font-sans text-slate-100 flex flex-col items-center">
      <div className="w-full max-w-xl flex items-center justify-between mb-6 print:hidden">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <ShieldCheck size={16} />
          </div>
          <span className="text-xs font-black tracking-wider uppercase text-slate-300">Confidential Payslip</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleShare}
            className="h-8 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-xs font-bold text-slate-300 border border-slate-800 flex items-center gap-1.5 transition-colors"
          >
            <Share2 size={13} /> {copied ? "Link Copied!" : "Share"}
          </button>
          <button
            onClick={handlePrint}
            className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1.5 transition-colors shadow-lg shadow-emerald-900/40"
          >
            <Printer size={13} /> Print / Save PDF
          </button>
        </div>
      </div>

      <div className="w-full max-w-xl bg-white text-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-slate-200 print:border-none print:shadow-none print:w-full">
        <div className="bg-slate-900 text-white p-8 text-center relative overflow-hidden">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 flex items-center justify-center text-slate-950 font-black text-xl mx-auto mb-3 shadow-lg shadow-emerald-500/30">
            {slip.store.name?.charAt(0) || "B"}
          </div>
          <h1 className="text-xl font-black tracking-tight">{slip.store.name}</h1>
          <p className="text-xs text-slate-400 font-medium mt-1 max-w-sm mx-auto">{slip.store.address}</p>
          <div className="flex items-center justify-center gap-4 mt-3 text-[11px] text-slate-400 font-medium">
            {slip.store.phone && <span className="flex items-center gap-1"><Phone size={10} /> {slip.store.phone}</span>}
          </div>
        </div>

        <div className="bg-slate-50 border-b border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Pay Period</span>
            <p className="text-base font-black text-slate-900">{periodLabel}</p>
          </div>
          <div className="text-right">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Status</span>
            <p className="text-xs font-bold text-slate-700">{slip.status}{slip.paidAt ? ` · ${new Date(slip.paidAt).toLocaleDateString("en-IN")}` : ""}</p>
          </div>
        </div>

        <div className="p-6 border-b border-slate-100 grid grid-cols-2 gap-4 text-xs">
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Employee</span>
            <p className="font-extrabold text-slate-900 mt-0.5">{slip.employee.name}</p>
            {slip.employee.employeeCode && <p className="text-[11px] font-mono text-slate-500">{slip.employee.employeeCode}</p>}
          </div>
          <div className="text-right">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Department / Role</span>
            <p className="font-extrabold text-slate-900 mt-0.5">{slip.employee.department}</p>
            <p className="text-[11px] text-slate-500">{slip.employee.designation}</p>
          </div>
        </div>

        <div className="p-6 border-b border-slate-100 grid grid-cols-3 gap-4 text-center text-xs">
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block">Days Present</span>
            <p className="font-black text-slate-900 text-sm mt-0.5">{slip.daysPresent}</p>
          </div>
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block">Days Absent (LOP)</span>
            <p className="font-black text-rose-600 text-sm mt-0.5">{slip.daysAbsent}</p>
          </div>
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block">Paid Leave &amp; Off Days</span>
            <p className="font-black text-slate-900 text-sm mt-0.5">{slip.paidLeaveDays}</p>
          </div>
        </div>

        <div className="p-6">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                <th className="py-2 text-left">Earnings</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
              <tr><td className="py-2">Basic Salary</td><td className="py-2 text-right font-mono">{fmtINR(slip.basicSalary)}</td></tr>
              <tr><td className="py-2">House Rent Allowance</td><td className="py-2 text-right font-mono">{fmtINR(slip.hra)}</td></tr>
              <tr><td className="py-2">Special Allowances</td><td className="py-2 text-right font-mono">{fmtINR(slip.allowances)}</td></tr>
              {slip.otherEarnings > 0 && (
                <tr><td className="py-2">Other Earnings</td><td className="py-2 text-right font-mono">{fmtINR(slip.otherEarnings)}</td></tr>
              )}
            </tbody>
          </table>

          <table className="w-full text-xs border-collapse mt-4">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                <th className="py-2 text-left">Deductions</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
              {slip.pfDeduction > 0 && <tr><td className="py-2">Provident Fund</td><td className="py-2 text-right font-mono text-rose-600">-{fmtINR(slip.pfDeduction)}</td></tr>}
              {slip.esiDeduction > 0 && <tr><td className="py-2">ESI</td><td className="py-2 text-right font-mono text-rose-600">-{fmtINR(slip.esiDeduction)}</td></tr>}
              {slip.professionalTax > 0 && <tr><td className="py-2">Professional Tax</td><td className="py-2 text-right font-mono text-rose-600">-{fmtINR(slip.professionalTax)}</td></tr>}
              {slip.tdsDeduction > 0 && <tr><td className="py-2">TDS</td><td className="py-2 text-right font-mono text-rose-600">-{fmtINR(slip.tdsDeduction)}</td></tr>}
              {slip.lopDeduction > 0 && <tr><td className="py-2">Loss of Pay ({slip.daysAbsent} day(s))</td><td className="py-2 text-right font-mono text-rose-600">-{fmtINR(slip.lopDeduction)}</td></tr>}
              {slip.otherDeductions > 0 && <tr><td className="py-2">Other Deductions</td><td className="py-2 text-right font-mono text-rose-600">-{fmtINR(slip.otherDeductions)}</td></tr>}
            </tbody>
          </table>

          <div className="mt-6 bg-slate-50 rounded-2xl p-4 space-y-2 text-xs font-semibold border border-slate-100">
            <div className="flex justify-between text-slate-500">
              <span>Gross Earnings</span>
              <span className="font-mono text-slate-800">{fmtINR(slip.grossEarnings)}</span>
            </div>
            <div className="flex justify-between text-rose-600">
              <span>Total Deductions</span>
              <span className="font-mono">-{fmtINR(slip.totalDeductions)}</span>
            </div>
            <div className="h-px bg-slate-200 my-1" />
            <div className="flex justify-between text-base font-black text-slate-900">
              <span>Net Salary</span>
              <span className="text-emerald-600 font-mono">{fmtINR(slip.netSalary)}</span>
            </div>
          </div>

          <div className="mt-8 text-center pt-4 border-t border-slate-100">
            <p className="text-xs font-extrabold text-slate-800">This is a system-generated payslip.</p>
          </div>
        </div>

        <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 text-center text-[10px] text-slate-400 font-bold">
          BillMaster ERP Payroll Engine
        </div>
      </div>
    </div>
  );
}
