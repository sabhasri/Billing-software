"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  ArrowLeft,
  PackageCheck,
  RefreshCw,
  Printer,
  FileText,
  CheckCircle2,
  Receipt,
  X,
  Building2,
  Warehouse,
  Calendar,
  DollarSign,
  AlertTriangle
} from "lucide-react";

export default function GRNDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = React.use(params);
  return (
    <PermissionGuard permission="products.view">
      <GRNDetailContent grnId={resolvedParams.id} />
    </PermissionGuard>
  );
}

function GRNDetailContent({ grnId }: { grnId: string }) {
  const [grn, setGrn] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Invoice Modal States
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [supplierInvoiceNum, setSupplierInvoiceNum] = useState("");
  const [invoiceSubmitting, setInvoiceSubmitting] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchGRN = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/grn/${grnId}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to load Goods Receipt Note details");
      }
      setGrn(json.data);
      if (json.data?.invoiceNumber) {
        setSupplierInvoiceNum(json.data.invoiceNumber);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load GRN");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchGRN();
  }, [grnId]);

  // Submit Invoice Creation
  const handleCreateInvoiceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grn) return;
    if (!supplierInvoiceNum.trim()) {
      return triggerToast("Supplier Invoice Number is required", "error");
    }

    setInvoiceSubmitting(true);
    try {
      const res = await fetch("/api/purchase-invoices/from-grn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goodsReceiptId: grn.id,
          supplierInvoiceNumber: supplierInvoiceNum.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to generate Purchase Invoice from GRN");
      }

      triggerToast(`Purchase Invoice ${json.data.invoiceNumber} created & posted! Accounts Payable updated.`, "success");
      setIsInvoiceModalOpen(false);
      fetchGRN();
    } catch (err: any) {
      triggerToast(err.message || "Failed to create invoice from GRN", "error");
    } finally {
      setInvoiceSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SidebarLayout title="GRN Detail">
        <div className="py-20 text-center font-sans">
          <RefreshCw size={28} className="animate-spin mx-auto mb-3 text-blue-600" />
          <p className="text-sm font-bold text-slate-600">Loading Goods Receipt Note Details...</p>
        </div>
      </SidebarLayout>
    );
  }

  if (error || !grn) {
    return (
      <SidebarLayout title="GRN Detail">
        <div className="max-w-xl mx-auto my-12 p-8 bg-white rounded-3xl border border-rose-100 shadow-xl text-center space-y-4 font-sans">
          <div className="w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle size={24} />
          </div>
          <h2 className="text-lg font-black text-slate-900">Goods Receipt Note Not Found</h2>
          <p className="text-xs text-slate-500 font-semibold">{error || "The requested GRN does not exist or has been deleted."}</p>
          <Link
            href="/purchases/grn"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-all"
          >
            <ArrowLeft size={14} /> Return to GRN List
          </Link>
        </div>
      </SidebarLayout>
    );
  }

  const activeItems = grn.items?.filter((i: any) => (i.receivedQty || 0) > 0) || [];
  const isInvoiced = grn.status === "Invoiced" || !!grn.invoiceNumber;

  return (
    <SidebarLayout title={`GRN ${grn.grnNumber}`}>
      <div className="bm-page">
        <PageHeader
          printable
          title={<span className="flex items-center gap-2">
            <Link
              href="/purchases/grn"
              className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl transition-all"
              title="Back to GRN List"
            >
              <ArrowLeft size={16} />
            </Link>
            GRN {grn.grnNumber}
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                  grn.status === "Invoiced" ? "bg-purple-100 text-purple-800 border border-purple-200" :
                  grn.status === "Received" || grn.status === "Completed" ? "bg-emerald-100 text-emerald-800 border border-emerald-200" :
                  grn.status === "Cancelled" ? "bg-rose-100 text-rose-800 border border-rose-200" : "bg-slate-100 text-slate-700"
                }`}>
                  {grn.status}
                </span>
          </span>}
          subtitle={<>Received on {new Date(grn.receiptDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</>}
        >
          <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Printer size={14} /> Print GRN
            </button>

            {isInvoiced ? (
              <span className="px-4 py-2 bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold rounded-xl text-xs flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Invoice Created ✓ ({grn.invoiceNumber})
              </span>
            ) : (
              <button
                onClick={() => setIsInvoiceModalOpen(true)}
                disabled={activeItems.length === 0 || grn.status === "Cancelled"}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-violet-600/20 disabled:opacity-50"
              >
                <FileText size={14} /> Create Supplier Invoice
              </button>
            )}
        </PageHeader>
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

        {/* Info Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Supplier</span>
            <p className="font-bold text-slate-900 mt-1 text-sm">{grn.supplier?.name || "N/A"}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Warehouse</span>
            <p className="font-bold text-slate-900 mt-1 text-sm">{grn.warehouse?.name || "N/A"}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">PO Reference</span>
            <p className="font-bold text-slate-900 mt-1 text-sm">{grn.purchaseOrder?.poNumber || "Direct Receipt"}</p>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Total Amount</span>
            <p className="font-black text-slate-900 mt-1 text-base">₹{Number(grn.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
          </div>
        </div>

        {/* Line Items Card */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider">Received Inventory Line Items</h3>
            <span className="text-xs text-slate-400 font-semibold">{grn.items?.length || 0} Products</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                  <th className="py-3 px-4">Product Details</th>
                  <th className="py-3 px-3">Batch Number</th>
                  <th className="py-3 px-2 text-center">Ordered</th>
                  <th className="py-3 px-2 text-center">Received</th>
                  <th className="py-3 px-2 text-center">Accepted</th>
                  <th className="py-3 px-2 text-center">Damaged</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {grn.items?.map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">{item.product?.name || "Product"}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{item.product?.sku || item.productId}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">{item.batch?.batchNumber || item.batchNumber || "Default"}</td>
                    <td className="py-3 px-2 text-center font-bold text-slate-600">{item.orderedQty}</td>
                    <td className="py-3 px-2 text-center font-black text-blue-600">{item.receivedQty}</td>
                    <td className="py-3 px-2 text-center font-black text-emerald-600">{item.acceptedQty}</td>
                    <td className="py-3 px-2 text-center font-black text-rose-600">{item.damagedQty}</td>
                    <td className="py-3 px-4 text-right">₹{Number(item.purchasePrice || 0).toFixed(2)}</td>
                    <td className="py-3 px-4 text-right font-black text-slate-900">₹{Number(item.lineTotal || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Create Supplier Invoice */}
        {isInvoiceModalOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    <Receipt className="text-emerald-600" size={18} /> Create Supplier Invoice — {grn.grnNumber}
                  </h3>
                  <p className="text-xs text-slate-400">Pre-populated line items & quantities from GRN</p>
                </div>
                <button onClick={() => setIsInvoiceModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateInvoiceSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                
                {/* Metadata */}
                <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Supplier (Read-Only)</span>
                    <p className="font-bold text-slate-900 mt-0.5">{grn.supplier?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Target Warehouse (Read-Only)</span>
                    <p className="font-bold text-slate-900 mt-0.5">{grn.warehouse?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Source GRN Reference</span>
                    <p className="font-bold text-slate-900 mt-0.5">{grn.grnNumber}</p>
                  </div>
                </div>

                {/* Supplier Invoice Number Input */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-700 uppercase flex items-center gap-1">
                    Supplier Invoice Number <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. INV-SUP-99812 (Supplier's own invoice reference)"
                    value={supplierInvoiceNum}
                    onChange={(e) => setSupplierInvoiceNum(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                  <p className="text-[10px] text-slate-400 font-normal">Must be unique for this supplier to prevent accidental duplicate entries.</p>
                </div>

                {/* Received Goods Line Items Table */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Received Line Items</label>
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                          <th className="py-2.5 px-3">Product</th>
                          <th className="py-2.5 px-2 text-center">Qty Received</th>
                          <th className="py-2.5 px-3 text-right">Unit Price</th>
                          <th className="py-2.5 px-3 text-right">Tax Rate %</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeItems.map((item: any, idx: number) => {
                          const qty = Number(item.receivedQty || 0);
                          const price = Number(item.purchasePrice || item.product?.purchasePrice || 0);
                          const taxPct = Number(item.taxPercent || item.product?.gstRate || 0);
                          const lineTaxable = qty * price;
                          const lineTax = (lineTaxable * taxPct) / 100;
                          const lineTotal = lineTaxable + lineTax;

                          return (
                            <tr key={idx}>
                              <td className="py-2.5 px-3 font-bold text-slate-900">{item.product?.name || "Product"}</td>
                              <td className="py-2.5 px-2 text-center font-extrabold text-blue-600">{qty}</td>
                              <td className="py-2.5 px-3 text-right font-semibold">₹{price.toFixed(2)}</td>
                              <td className="py-2.5 px-3 text-right font-semibold text-amber-700">{taxPct}%</td>
                              <td className="py-2.5 px-3 text-right font-black text-slate-900">₹{lineTotal.toFixed(2)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Financial Summary */}
                {(() => {
                  let subtotal = 0;
                  let totalTax = 0;
                  activeItems.forEach((i: any) => {
                    const qty = Number(i.receivedQty || 0);
                    const price = Number(i.purchasePrice || i.product?.purchasePrice || 0);
                    const taxPct = Number(i.taxPercent || i.product?.gstRate || 0);
                    const gross = qty * price;
                    subtotal += gross;
                    totalTax += (gross * taxPct) / 100;
                  });
                  const freight = Number(grn.freightCharges || 0);
                  const other = Number(grn.otherCharges || 0);
                  const grandTotal = Math.round(subtotal + totalTax + freight + other);

                  return (
                    <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-2">
                      <div className="flex items-center justify-between text-slate-300 text-xs">
                        <span>Subtotal (Line Items)</span>
                        <span className="font-bold">₹{subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-300 text-xs">
                        <span>GST Tax</span>
                        <span className="font-bold">₹{totalTax.toFixed(2)}</span>
                      </div>
                      {(freight > 0 || other > 0) && (
                        <div className="flex items-center justify-between text-slate-300 text-xs">
                          <span>Freight & Other Charges</span>
                          <span className="font-bold">₹{(freight + other).toFixed(2)}</span>
                        </div>
                      )}
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between font-black text-sm">
                        <span className="text-emerald-400">Grand Total Payable</span>
                        <span className="text-emerald-400 text-base">₹{grandTotal.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Footer Actions */}
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsInvoiceModalOpen(false)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={invoiceSubmitting}
                    className="px-6 py-2 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-violet-600/20 disabled:opacity-50"
                  >
                    {invoiceSubmitting && <RefreshCw size={14} className="animate-spin" />}
                    Save & Post Supplier Invoice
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
