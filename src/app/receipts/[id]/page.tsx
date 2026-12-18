"use client";

import React, { useEffect, useState, use } from "react";
import {
  Printer,
  Download,
  Share2,
  CheckCircle,
  Building2,
  Phone,
  Mail,
  MapPin,
  FileText,
  ShieldCheck,
  ArrowLeft,
} from "lucide-react";

function fmtINR(n: number) {
  return "₹" + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function PublicReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [receipt, setReceipt] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    async function loadReceipt() {
      try {
        const res = await fetch(`/api/receipts/${id}`);
        if (!res.ok) {
          const json = await res.json();
          throw new Error(json.error || "Receipt not found");
        }
        const data = await res.json();
        setReceipt(data);
      } catch (err: any) {
        setError(err.message || "Failed to load digital receipt");
      } finally {
        setLoading(false);
      }
    }
    loadReceipt();
  }, [id]);

  const handlePrint = () => {
    window.print();
  };

  // "Complete & Print Bill" opens this page with ?print=1 so the print box appears by itself.
  useEffect(() => {
    if (!receipt || new URLSearchParams(window.location.search).get("print") !== "1") return;
    const timer = setTimeout(() => window.print(), 400);
    return () => clearTimeout(timer);
  }, [receipt]);

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: `Receipt #${receipt?.invoiceNumber} - ${receipt?.store.name}`,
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
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 font-sans text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-bold text-slate-400">Loading your digital receipt...</p>
        </div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 font-sans text-white">
        <div className="bg-slate-800 border border-slate-700 rounded-2xl p-8 max-w-md w-full text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
            <FileText size={24} />
          </div>
          <h2 className="text-lg font-black text-white">Receipt Unavailable</h2>
          <p className="text-xs text-slate-400 font-medium leading-relaxed">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 py-8 px-4 font-sans text-slate-100 flex flex-col items-center">
      
      {/* Action Bar (Hidden on Print) */}
      <div className="w-full max-w-xl flex items-center justify-between mb-6 print:hidden">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <ShieldCheck size={16} />
          </div>
          <span className="text-xs font-black tracking-wider uppercase text-slate-300">Verified Digital Receipt</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleShare}
            className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-300 border border-slate-700 flex items-center gap-1.5 transition-colors"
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

      {/* Main Digital Receipt Card */}
      <div className="w-full max-w-xl bg-white text-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-slate-200 print:border-none print:shadow-none print:w-full">
        
        {/* Header Branding */}
        <div className="bg-slate-900 text-white p-8 text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
          
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 flex items-center justify-center text-slate-950 font-black text-xl mx-auto mb-3 shadow-lg shadow-emerald-500/30">
            {receipt.store.name?.charAt(0) || "B"}
          </div>

          <h1 className="text-xl font-black tracking-tight">{receipt.store.name}</h1>
          <p className="text-xs text-slate-400 font-medium mt-1 max-w-sm mx-auto">{receipt.store.address}</p>

          <div className="flex items-center justify-center gap-4 mt-3 text-[11px] text-slate-400 font-medium">
            {receipt.store.phone && <span className="flex items-center gap-1"><Phone size={10} /> {receipt.store.phone}</span>}
            {receipt.store.gstNumber && <span className="flex items-center gap-1 text-emerald-400 font-bold">GSTIN: {receipt.store.gstNumber}</span>}
          </div>
        </div>

        {/* Invoice Summary Banner */}
        <div className="bg-slate-50 border-b border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Tax Invoice Number</span>
            <p className="text-base font-black font-mono text-slate-900">{receipt.invoiceNumber}</p>
          </div>
          <div className="text-right">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Date & Time</span>
            <p className="text-xs font-bold text-slate-700">
              {new Date(receipt.date).toLocaleDateString("en-IN", {
                day: "2-digit",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>

        {/* Customer & Payment Meta */}
        <div className="p-6 border-b border-slate-100 grid grid-cols-2 gap-4 text-xs font-sans">
          <div>
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Billed To</span>
            <p className="font-extrabold text-slate-900 mt-0.5">{receipt.customer.name}</p>
            {receipt.customer.phone && <p className="text-[11px] font-mono text-slate-500">{receipt.customer.phone}</p>}
            {receipt.customer.email && <p className="text-[11px] text-slate-500">{receipt.customer.email}</p>}
          </div>
          <div className="text-right">
            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">Payment Status</span>
            <div className="flex items-center justify-end gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-bold text-slate-900">{receipt.paymentMode} ({receipt.status})</span>
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="p-6">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                <th className="py-2 text-left">Item Description</th>
                <th className="py-2 text-center">Qty</th>
                <th className="py-2 text-right">Price</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
              {receipt.items.map((item: any) => (
                <tr key={item.id}>
                  <td className="py-3 pr-2">
                    <p className="font-bold text-slate-900">{item.productName}</p>
                    {item.sku && <p className="text-[9px] font-mono text-slate-400 font-normal">SKU: {item.sku}</p>}
                  </td>
                  <td className="py-3 text-center font-extrabold text-slate-900">{item.quantity}</td>
                  <td className="py-3 text-right text-slate-600 font-mono">{fmtINR(item.sellingPrice)}</td>
                  <td className="py-3 text-right font-extrabold text-slate-900 font-mono">{fmtINR(item.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Financial Breakdown */}
          <div className="mt-6 bg-slate-50 rounded-2xl p-4 space-y-2 text-xs font-semibold border border-slate-100">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span className="font-mono text-slate-800">{fmtINR(receipt.subtotal)}</span>
            </div>
            {receipt.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discount</span>
                <span className="font-mono">-{fmtINR(receipt.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500">
              <span>Taxes (CGST + SGST)</span>
              <span className="font-mono text-slate-800">{fmtINR(receipt.cgst + receipt.sgst)}</span>
            </div>
            {!!receipt.roundOff && (
              <div className="flex justify-between text-slate-500">
                <span>Round Off</span>
                <span className="font-mono text-slate-800">{receipt.roundOff > 0 ? "+" : "-"}{fmtINR(Math.abs(receipt.roundOff))}</span>
              </div>
            )}
            <div className="h-px bg-slate-200 my-1" />
            <div className="flex justify-between text-base font-black text-slate-900">
              <span>Grand Total Paid</span>
              <span className="text-emerald-600 font-mono">{fmtINR(receipt.grandTotal)}</span>
            </div>
          </div>

          {/* Thank You Footer */}
          <div className="mt-8 text-center pt-4 border-t border-slate-100">
            <p className="text-xs font-extrabold text-slate-800">Thank you for shopping with us!</p>
            <p className="text-[10px] text-slate-400 font-medium mt-0.5">Please retain this digital receipt for returns & support.</p>
          </div>
        </div>

        {/* Footer info bar */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 text-center text-[10px] text-slate-400 font-bold">
          Powered by BillMaster ERP Digital Receipt Engine
        </div>

      </div>
    </div>
  );
}
