"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Customer, CustomerPayment, LedgerEntry, Invoice } from "@/lib/store";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  Users,
  UserPlus,
  Search,
  Download,
  Upload,
  Eye,
  Edit2,
  Trash2,
  IndianRupee,
  AlertTriangle,
  Phone,
  MapPin,
  Calendar,
  X,
  Plus,
  CreditCard,
  BookOpen,
  Printer,
  Send,
  Building2,
  ShieldAlert,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
} from "lucide-react";

// ─── helpers ────────────────────────────────────────────────────────────────
type CustomerType = "Retail" | "Wholesale" | "Credit";
type PaymentMethod = "Cash" | "UPI" | "Card" | "Bank Transfer";

const TYPE_CONFIG: Record<CustomerType, { badge: string }> = {
  Retail:    { badge: "bg-blue-50 text-blue-700 border border-blue-200/60" },
  Wholesale: { badge: "bg-purple-50 text-purple-700 border border-purple-200/60" },
  Credit:    { badge: "bg-amber-50 text-amber-700 border border-amber-200/60" },
};

const METHOD_ICONS: Record<string, React.ReactNode> = {
  Cash:          <IndianRupee size={11} />,
  UPI:           <Phone size={11} />,
  Card:          <CreditCard size={11} />,
  "Bank Transfer": <Building2 size={11} />,
};

function fmtINR(n: number) {
  return "₹" + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ─── Summary Card ──────────────────────────────────────────────────────────
// ─── Record Payment Modal ──────────────────────────────────────────────────
function PaymentModal({ customer, onClose, onSave }: {
  customer: Customer;
  onClose: () => void;
  onSave: (payment: Omit<CustomerPayment, "id">) => void;
}) {
  const [method, setMethod] = useState<PaymentMethod>("Cash");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const outstandingAmt = customer.outstandingCredit || 0;
  const paymentAmt = parseFloat(amount) || 0;
  const newOutstanding = Math.max(0, outstandingAmt - paymentAmt);
  const newAvailable = (customer.creditLimit || 0) > 0 ? Math.max(0, (customer.creditLimit || 0) - newOutstanding) : 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) return;
    onSave({
      customerId: customer.id,
      date: new Date().toISOString().split("T")[0],
      method,
      amount: amt,
      reference: reference.trim() || `REF-${Date.now().toString().slice(-6)}`,
      note: note.trim() || `Payment from ${customer.name}`,
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <ArrowDownLeft size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900 font-sans">Receive Payment</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>
        <div className="p-6 space-y-4">
          
          {/* Customer chip */}
          <div className="space-y-2">
            <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-black text-sm">
                {customer.name?.charAt(0) || "?"}
              </div>
              <div className="font-sans">
                <p className="font-bold text-sm text-slate-900">{customer.name}</p>
                <p className="text-[10px] text-slate-500 font-bold">Limit: {(customer.creditLimit || 0) > 0 ? fmtINR(customer.creditLimit) : "No Limit"}</p>
              </div>
            </div>

            {/* Live recalculation box */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl font-sans">
              <div>
                <p className="text-[9px] text-slate-400 uppercase font-black">Outstanding</p>
                <p className="text-xs font-extrabold text-slate-800">{fmtINR(outstandingAmt)}</p>
              </div>
              <div>
                <p className="text-[9px] text-rose-500 uppercase font-black">New Outstanding</p>
                <p className="text-xs font-black text-rose-700">{fmtINR(newOutstanding)}</p>
              </div>
              <div>
                <p className="text-[9px] text-emerald-500 uppercase font-black">New Available</p>
                <p className="text-xs font-black text-emerald-700">{(customer.creditLimit || 0) > 0 ? fmtINR(newAvailable) : "—"}</p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs font-sans">
            {/* Payment method */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Payment Method</label>
              <div className="grid grid-cols-4 gap-2">
                {(["Cash", "UPI", "Card", "Bank Transfer"] as PaymentMethod[]).map(m => (
                  <button key={m} type="button" onClick={() => setMethod(m)}
                    className={`py-2 rounded-xl border font-bold text-[10px] transition-all flex flex-col items-center gap-1 ${method === m ? "bg-slate-900 border-slate-900 text-white shadow-sm" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"}`}
                  >
                    {METHOD_ICONS[m] || null}{m}
                  </button>
                ))}
              </div>
            </div>

            {/* Amount */}
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Payment Amount (₹) *</label>
              <input type="number" required min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)}
                placeholder="Enter amount collected"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm font-extrabold focus:outline-none focus:ring-1 focus:ring-violet-500" />
            </div>

            {/* Reference */}
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Reference / UTR Number</label>
              <input type="text" value={reference} onChange={e => setReference(e.target.value)}
                placeholder="e.g. UPI-TX12345, NEFT ref..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none" />
            </div>

            {/* Note */}
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Note</label>
              <input type="text" value={note} onChange={e => setNote(e.target.value)}
                placeholder="Optional note..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none" />
            </div>

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl">Cancel</button>
              <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl transition-all">
                Save Payment
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

// ─── Add / Edit Customer Modal ─────────────────────────────────────────────
function CustomerFormModal({ customer, onClose, onSave }: {
  customer: Customer | null;
  onClose: () => void;
  onSave: (c: any) => void;
}) {
  const [customerCode, setCustomerCode] = useState((customer as any)?.customerCode || "");
  const [name, setName] = useState(customer?.name || "");
  const [phone, setPhone] = useState(customer?.phone || "");
  const [altPhone, setAltPhone] = useState((customer as any)?.altPhone || "");
  const [email, setEmail] = useState((customer as any)?.email || "");
  const [address, setAddress] = useState(customer?.address || "");
  const [city, setCity] = useState((customer as any)?.city || "");
  const [state, setState] = useState((customer as any)?.state || "");
  const [pincode, setPincode] = useState((customer as any)?.pincode || "");
  const [gst, setGst] = useState(customer?.gstNumber || "");
  const [type, setType] = useState<string>(customer?.customerType || "Retail");
  const [limit, setLimit] = useState(String(customer?.creditLimit || ""));
  const [openingBalance, setOpeningBalance] = useState("0");
  const [status, setStatus] = useState<"Active"|"Inactive">(customer?.status || "Active");
  const [preferredInvoiceDelivery, setPreferredInvoiceDelivery] = useState<string>((customer as any)?.preferredInvoiceDelivery || "ASK_EVERY_TIME");
  const [notes, setNotes] = useState((customer as any)?.notes || "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      customerCode: customerCode.trim() || undefined,
      name: name.trim(),
      phone: phone.trim() || null,
      altPhone: altPhone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      city: city.trim() || null,
      state: state.trim() || null,
      pincode: pincode.trim() || null,
      gstNumber: gst.trim() || null,
      customerType: type,
      creditLimit: parseFloat(limit) || 0,
      openingBalance: parseFloat(openingBalance) || 0,
      status,
      preferredInvoiceDelivery,
      notes: notes.trim() || null,
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl border border-slate-100 animate-in zoom-in-95 duration-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900 font-sans">{customer ? "Edit Customer Master" : "Add New Customer Master"}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-3.5 text-xs font-sans max-h-[80vh] overflow-y-auto">
          
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Customer Code (Auto-generated if blank)</label>
              <input value={customerCode} onChange={e => setCustomerCode(e.target.value)} placeholder="e.g. CUST-00001"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Full Name *</label>
              <input required value={name} onChange={e => setName(e.target.value)} placeholder="Customer full name"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Mobile Phone *</label>
              <input required value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit phone"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Alternate Phone</label>
              <input value={altPhone} onChange={e => setAltPhone(e.target.value)} placeholder="Optional alt phone"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Email Address</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="customer@email.com"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">GSTIN / Tax ID</label>
              <input value={gst} onChange={e => setGst(e.target.value)} placeholder="15-digit GSTIN (Optional)"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Customer Type</label>
              <select value={type} onChange={e => setType(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold focus:outline-none">
                <option>Retail</option>
                <option>Wholesale</option>
                <option>Corporate</option>
                <option>Credit</option>
                <option>B2B</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Preferred Invoice Delivery</label>
            <select value={preferredInvoiceDelivery} onChange={e => setPreferredInvoiceDelivery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500">
              <option value="ASK_EVERY_TIME">Ask Every Time (Default)</option>
              <option value="WHATSAPP">WhatsApp</option>
              <option value="SMS">SMS</option>
              <option value="EMAIL">Email</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Street Address</label>
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Street address or landmark"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">City</label>
              <input value={city} onChange={e => setCity(e.target.value)} placeholder="City"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">State</label>
              <input value={state} onChange={e => setState(e.target.value)} placeholder="State"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Pincode</label>
              <input value={pincode} onChange={e => setPincode(e.target.value)} placeholder="Pincode"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Credit Limit (₹)</label>
              <input type="number" min="0" step="0.01" value={limit} onChange={e => setLimit(e.target.value)} placeholder="0 = no credit limit"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            {!customer && (
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Opening Balance (₹)</label>
                <input type="number" min="0" step="0.01" value={openingBalance} onChange={e => setOpeningBalance(e.target.value)} placeholder="Initial debit balance"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Notes & Internal Remarks</label>
            <textarea rows={2} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Optional internal notes..."
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
          </div>

          <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-100">
            <div>
              <p className="text-xs font-bold text-slate-900">Active Status</p>
              <p className="text-[10px] text-slate-400 font-semibold">Inactive customers are hidden from new POS sales</p>
            </div>
            <button type="button" onClick={() => setStatus(s => s === "Active" ? "Inactive" : "Active")}
              className={`w-11 h-6 rounded-full p-1 transition-all ${status === "Active" ? "bg-emerald-500" : "bg-slate-300"}`}>
              <div className={`w-4 h-4 rounded-full bg-white transition-all ${status === "Active" ? "translate-x-5" : "translate-x-0"}`} />
            </button>
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl">Cancel</button>
            <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl shadow-xs transition-all">
              {customer ? "Save Changes" : "Add Customer Master"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Sale Detail Modal Component ───────────────────────────────────────────
function SaleDetailModal({ sale, onClose }: { sale: any; onClose: () => void }) {
  if (!sale) return null;

  const [deliveryHistory, setDeliveryHistory] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [showSendModal, setShowSendModal] = useState(false);
  const [selectedChannel, setSelectedChannel] = useState<"WHATSAPP" | "SMS" | "EMAIL">("WHATSAPP");
  const [recipientInput, setRecipientInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const formatDate = (d: any) => {
    if (!d) return "—";
    const dateObj = new Date(d);
    return dateObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  const loadHistory = async () => {
    try {
      setLoadingHistory(true);
      const res = await fetch(`/api/invoices/${sale.id}/delivery-history`);
      if (res.ok) {
        const data = await res.json();
        setDeliveryHistory(data);
      }
    } catch (e) {
      console.error("Failed to load delivery history", e);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [sale.id]);

  const handleOpenSend = (channelOverride?: "WHATSAPP" | "SMS" | "EMAIL") => {
    const ch = channelOverride || "WHATSAPP";
    setSelectedChannel(ch);
    const defaultRecipient = ch === "EMAIL" ? sale.customerEmailFallback || "" : sale.customerPhoneFallback || "";
    setRecipientInput(defaultRecipient);
    setToast(null);
    setShowSendModal(true);
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setToast(null);

    try {
      const res = await fetch(`/api/invoices/${sale.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: selectedChannel, recipient: recipientInput.trim() || undefined }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `Failed to send invoice via ${selectedChannel}`);
      setToast({ type: "success", message: `Invoice sent via ${selectedChannel} successfully!` });
      await loadHistory();
      setTimeout(() => setShowSendModal(false), 1500);
    } catch (err: any) {
      setToast({ type: "error", message: err.message || "Failed to deliver invoice" });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-100 animate-in zoom-in-95 duration-200 overflow-hidden font-sans">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 font-extrabold flex items-center justify-center text-xs">
              <FileText size={16} />
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm">Invoice #{sale.invoiceNumber}</h3>
              <p className="text-[10px] text-slate-400 font-semibold">{formatDate(sale.date)}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400">
            <X size={15} />
          </button>
        </div>

        {/* Invoice Summary Row */}
        <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto text-xs">
          <div className="grid grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
            <div>
              <p className="text-[9px] font-extrabold uppercase text-slate-400">Payment Mode</p>
              <span className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                sale.paymentMode === "Credit" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
              }`}>
                {sale.paymentMode}
              </span>
            </div>
            <div>
              <p className="text-[9px] font-extrabold uppercase text-slate-400">Cashier / Staff</p>
              <p className="font-bold text-slate-800 mt-0.5">{sale.cashierName || "Cashier"}</p>
            </div>
            <div>
              <p className="text-[9px] font-extrabold uppercase text-slate-400">Invoice Status</p>
              <span className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                sale.status === "Completed" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
              }`}>
                {sale.status}
              </span>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400">
                  <th className="py-2.5 px-3 text-left">Item</th>
                  <th className="py-2.5 text-center">Qty</th>
                  <th className="py-2.5 text-right">Price</th>
                  <th className="py-2.5 text-right">Disc %</th>
                  <th className="py-2.5 text-right">GST %</th>
                  <th className="py-2.5 text-right px-3">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                {(sale.items || []).map((item: any, idx: number) => (
                  <tr key={idx} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-bold text-slate-900">
                      {item.productName}
                      {item.sku && <span className="block text-[9px] font-mono text-slate-400 font-normal">SKU: {item.sku}</span>}
                    </td>
                    <td className="py-2.5 text-center font-extrabold text-slate-900">{item.quantity}</td>
                    <td className="py-2.5 text-right text-slate-700">{fmtINR(item.sellingPrice)}</td>
                    <td className="py-2.5 text-right text-slate-500">{item.discountPercent || 0}%</td>
                    <td className="py-2.5 text-right text-slate-500">{item.gstRate || 0}%</td>
                    <td className="py-2.5 text-right px-3 font-extrabold text-slate-900">{fmtINR(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Financial Breakdown */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs font-semibold">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span>{fmtINR(sale.subtotal || 0)}</span>
            </div>
            {sale.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600">
                <span>Discount</span>
                <span>-{fmtINR(sale.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-slate-600">
              <span>CGST + SGST</span>
              <span>{fmtINR((sale.cgst || 0) + (sale.sgst || 0))}</span>
            </div>
            <div className="h-px bg-slate-200 my-1" />
            <div className="flex justify-between text-sm font-black text-slate-900">
              <span>Grand Total</span>
              <span className="text-emerald-700">{fmtINR(sale.total || 0)}</span>
            </div>
          </div>

          {/* Delivery History Section */}
          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider flex items-center gap-1.5">
                <Send size={13} className="text-emerald-500" />
                <span>Invoice Delivery History</span>
              </h4>
              <button
                type="button"
                onClick={() => handleOpenSend()}
                className="text-[10px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition-colors"
              >
                + Send Invoice
              </button>
            </div>

            {loadingHistory ? (
              <p className="text-[11px] text-slate-400 italic">Loading delivery logs...</p>
            ) : deliveryHistory.length === 0 ? (
              <div className="text-[11px] text-slate-500 bg-white p-3 rounded-lg border border-slate-100 text-center font-medium">
                No delivery attempts recorded yet for this invoice.
              </div>
            ) : (
              <div className="space-y-2">
                {deliveryHistory.map((item: any) => (
                  <div key={item.id} className="bg-white border border-slate-200/80 rounded-lg p-2.5 flex items-center justify-between text-xs">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{item.channel}</span>
                        <span className="text-[10px] font-mono text-slate-500">({item.recipient})</span>
                        <span className={`px-1.5 py-0.5 text-[9px] font-bold rounded ${
                          item.status === "SENT" || item.status === "DELIVERED" || item.status === "READ"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}>
                          {item.status === "SENT" || item.status === "DELIVERED" ? "✓ Delivered" : `✗ ${item.status}`}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 font-mono">{formatDate(item.createdAt)}</p>
                      {item.errorMessage && (
                        <p className="text-[10px] text-rose-600 font-medium">Reason: {item.errorMessage}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleOpenSend(item.channel)}
                      className="text-[10px] font-extrabold text-slate-700 hover:bg-slate-100 border border-slate-200 px-2 py-1 rounded-md"
                    >
                      Retry / Send Again
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Action Buttons Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs rounded-xl"
          >
            Close
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm"
            >
              <Printer size={13} />
              <span>Print</span>
            </button>
            <button
              onClick={() => window.open(`/receipts/${sale.id}`, "_blank")}
              className="px-3.5 py-2 border border-slate-200 hover:bg-slate-100 text-slate-800 font-bold text-xs rounded-xl flex items-center gap-1.5"
            >
              <Download size={13} />
              <span>Download PDF</span>
            </button>
            <button
              onClick={() => handleOpenSend()}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 shadow-md shadow-violet-600/20"
            >
              <Send size={13} />
              <span>Send Invoice</span>
            </button>
          </div>
        </div>

      </div>

      {/* Send Invoice Modal */}
      {showSendModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-[60] p-4">
          <form onSubmit={handleSendSubmit} className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4 border border-slate-100">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <Send size={16} className="text-emerald-500" />
                <span>Send Invoice to Customer</span>
              </h3>
              <button type="button" onClick={() => setShowSendModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-2.5 rounded-xl space-y-1">
                <p className="text-[10px] text-slate-400 font-bold uppercase">Invoice #{sale.invoiceNumber}</p>
                <p className="text-xs font-extrabold text-slate-900">Total: {fmtINR(sale.total || 0)}</p>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Delivery Channel</label>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedChannel("WHATSAPP")}
                    className={`py-1.5 rounded-lg border text-[11px] font-bold ${
                      selectedChannel === "WHATSAPP" ? "bg-emerald-50 text-emerald-700 border-emerald-400" : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedChannel("SMS")}
                    className={`py-1.5 rounded-lg border text-[11px] font-bold ${
                      selectedChannel === "SMS" ? "bg-emerald-50 text-emerald-700 border-emerald-400" : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    SMS
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedChannel("EMAIL")}
                    className={`py-1.5 rounded-lg border text-[11px] font-bold ${
                      selectedChannel === "EMAIL" ? "bg-emerald-50 text-emerald-700 border-emerald-400" : "bg-slate-50 text-slate-600 border-slate-200"
                    }`}
                  >
                    Email
                  </button>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">
                  {selectedChannel === "EMAIL" ? "Email Address" : "Mobile Number"}
                </label>
                <input
                  type={selectedChannel === "EMAIL" ? "email" : "text"}
                  required
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  placeholder={selectedChannel === "EMAIL" ? "customer@example.com" : "9876543210"}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
              </div>

              {toast && (
                <div className={`p-2 rounded-lg text-[11px] font-bold text-center border ${
                  toast.type === "success" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"
                }`}>
                  {toast.message}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowSendModal(false)}
                className="flex-1 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSending}
                className="flex-1 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-extrabold shadow-sm"
              >
                {isSending ? "Sending..." : "SEND"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ─── Schedule Follow-up Modal ──────────────────────────────────────────────
function FollowupModal({ customer, onClose, onSave }: {
  customer: Customer;
  onClose: () => void;
  onSave: (data: any) => void;
}) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"Call" | "Meeting" | "Email" | "WhatsApp" | "Payment Reminder">("Call");
  const [followupDate, setFollowupDate] = useState(new Date().toISOString().split("T")[0]);
  const [description, setDescription] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      title: title.trim(),
      type,
      followupDate,
      description: description.trim() || null,
      status: "Pending",
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <Calendar size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900 font-sans">Schedule Customer Follow-up</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs font-sans">
          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Customer</label>
            <input type="text" disabled value={customer.name} className="w-full bg-slate-100 border border-slate-200 rounded-lg px-3 py-2 font-bold text-slate-700" />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Title / Subject *</label>
            <input type="text" required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Payment Reminder Call, Order Followup" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 font-bold focus:outline-none focus:ring-1 focus:ring-violet-500" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Follow-up Type</label>
              <select value={type} onChange={e => setType(e.target.value as any)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-bold focus:outline-none">
                <option value="Call">Phone Call</option>
                <option value="Meeting">In-Person Meeting</option>
                <option value="Email">Email</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Payment Reminder">Payment Reminder</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Scheduled Date *</label>
              <input type="date" required value={followupDate} onChange={e => setFollowupDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-bold focus:outline-none" />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Notes / Description</label>
            <textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Followup details..." className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold py-2.5 rounded-xl">Cancel</button>
            <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold py-2.5 rounded-xl">Save Follow-up</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Customer Profile Drawer Component ─────────────────────────────────────
function CustomerProfile({
  customer,
  profileDetails,
  onClose,
  onAddPayment,
  onReloadProfile,
}: {
  customer: Customer;
  profileDetails: any;
  onClose: () => void;
  onAddPayment: () => void;
  onReloadProfile?: () => void;
}) {
  const [tab, setTab] = useState<"ledger" | "sales-history" | "sales-returns" | "payment-history" | "followups" | "communications">("ledger");
  const [selectedSale, setSelectedSale] = useState<any>(null);
  const [showFollowupModal, setShowFollowupModal] = useState(false);

  const limit = Number(customer.creditLimit || 0);
  const outstanding = Number(customer.outstandingCredit || 0);
  const availableCredit = limit > 0 ? limit - outstanding : 0;
  const usage = limit > 0 ? (outstanding / limit) * 100 : 0;

  const isExceeded = limit > 0 && outstanding > limit;
  const isOverdue = limit > 0 && usage >= 90;
  const isNearLimit = limit > 0 && usage >= 70 && usage < 90;

  const creditStatus =
    limit === 0
      ? "No Credit Limit"
      : outstanding > limit
      ? "Limit Exceeded"
      : usage >= 70
      ? "Near Limit"
      : "Within Limit";

  const metrics = profileDetails?.metrics || {
    totalSales: 0,
    totalOrders: 0,
    totalPaid: 0,
    outstandingCredit: outstanding,
    lastSaleDate: null,
  };

  const custSales = profileDetails?.sales || [];
  const custPayments = profileDetails?.payments || [];
  const custLedger = profileDetails?.ledger || [];
  const custReturns = profileDetails?.salesReturns || [];
  const custFollowups = profileDetails?.followups || [];
  const custComms = profileDetails?.communications || [];

  const formatDateStr = (d: any) => {
    if (!d) return "—";
    const dateObj = new Date(d);
    return dateObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  };

  // ── Print Ledger ──────────────────────────────────────────────────────────
  const handlePrintLedger = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const ledgerRows = custLedger
      .map(
        (l: any) => `
        <tr>
          <td>${formatDateStr(l.date)}</td>
          <td>${l.referenceNo || "—"}</td>
          <td>${l.description || "—"}</td>
          <td class="right">${(l.debit || 0) > 0 ? fmtINR(l.debit) : "—"}</td>
          <td class="right">${(l.credit || 0) > 0 ? fmtINR(l.credit) : "—"}</td>
          <td class="right bold">${fmtINR(l.balance || 0)}</td>
        </tr>
      `
      )
      .join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Customer Ledger - ${customer.name}</title>
          <style>
            body { font-family: sans-serif; padding: 20px; color: #1e293b; }
            h2 { margin-bottom: 5px; }
            p { font-size: 12px; color: #64748b; margin-top: 0; }
            table { w-full; width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
            th { background-color: #f8fafc; font-size: 11px; text-transform: uppercase; }
            .right { text-align: right; }
            .bold { font-weight: bold; }
            .footer { margin-top: 30px; font-size: 11px; color: #94a3b8; text-align: center; }
          </style>
        </head>
        <body>
          <h2>Customer Account Statement</h2>
          <p><strong>Customer Name:</strong> ${customer.name} &nbsp;|&nbsp; <strong>Phone:</strong> ${customer.phone || "N/A"}</p>
          <p><strong>Printed On:</strong> ${new Date().toLocaleString("en-IN")}</p>
          
          <table>
            <thead>
              <tr>
                <th>Credit Limit</th>
                <th>Total Sales</th>
                <th>Total Paid</th>
                <th>Outstanding Balance</th>
                <th>Available Credit</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${limit > 0 ? fmtINR(limit) : "No Limit"}</td>
                <td style="color: #0f172a;">${fmtINR(metrics.totalSales)}</td>
                <td style="color: #10b981;">${fmtINR(metrics.totalPaid)}</td>
                <td style="color: #ef4444;">${fmtINR(outstanding)}</td>
                <td style="color: #2563eb;">${limit > 0 ? fmtINR(availableCredit) : "N/A"}</td>
              </tr>
            </tbody>
          </table>

          <h3 style="font-size: 14px; margin-top: 30px; border-bottom: 1px solid #cbd5e1; padding-bottom: 5px;">Detailed Transaction Ledger</h3>
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Reference No</th>
                <th>Description</th>
                <th class="right">Debit (Sale)</th>
                <th class="right">Credit (Payment)</th>
                <th class="right">Running Balance</th>
              </tr>
            </thead>
            <tbody>
              ${ledgerRows}
            </tbody>
          </table>

          <div class="footer">
            <p>Generated automatically via BillMaster ERP Suite.</p>
          </div>
          <script>window.onload = function() { window.print(); }</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // ── Export Excel (CSV) ────────────────────────────────────────────────────
  const handleExportCSV = () => {
    const headers = ["Date", "Reference Type", "Reference No", "Description", "Debit", "Credit", "Balance"];
    const rows = custLedger.map((l: any) => [
      formatDateStr(l.date),
      l.referenceType || "—",
      l.referenceNo || "—",
      l.description || "—",
      l.debit || 0,
      l.credit || 0,
      l.balance || 0,
    ]);

    const csvContent = [headers, ...rows].map((e) => e.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${(customer.name || "customer").replace(/\s+/g, "_")}_ledger.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ── Send WhatsApp Statement ───────────────────────────────────────────────
  const handleWhatsAppShare = async () => {
    const cleanPhone = (customer.phone || "").replace(/\D/g, "");
    const formattedPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

    const msg = `Dear ${customer.name || "Customer"},

Here is a summary of your credit statement from BillMaster:

*Credit Summary:*
• Credit Limit: ${limit > 0 ? fmtINR(limit) : "No Limit"}
• Current Outstanding: ${fmtINR(outstanding)}
• Available Credit: ${limit > 0 ? fmtINR(availableCredit) : "N/A"}
• Credit Status: ${creditStatus}

*Recent Ledger Transactions:*
${custLedger.slice(-5).map((l: any) => `• ${formatDateStr(l.date)} | ${l.description || "—"} | Debit: ${l.debit > 0 ? fmtINR(l.debit) : "—"} | Credit: ${l.credit > 0 ? fmtINR(l.credit) : "—"} | Bal: ${fmtINR(l.balance || 0)}`).join("\n")}

Please clear the outstanding amount of *${fmtINR(outstanding)}* at your earliest convenience. Thank you!`;

    window.open(`https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`, "_blank");

    try {
      await fetch(`/api/customers/${customer.id}/communications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "WhatsApp",
          subject: "Credit Statement Shared",
          message: msg,
          status: "Sent",
        }),
      });
      if (onReloadProfile) onReloadProfile();
    } catch (e) {
      console.error("Failed to log WhatsApp communication:", e);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex justify-end z-50 backdrop-blur-xs transition-opacity duration-300 font-sans">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-white h-screen shadow-2xl border-l border-slate-200 flex flex-col z-10 animate-in slide-in-from-right duration-300">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center text-white font-black text-base">
              {customer.name?.charAt(0) || "?"}
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm leading-snug">{customer.name}</h3>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${TYPE_CONFIG[customer.customerType]?.badge || "bg-slate-100"}`}>{customer.customerType}</span>
                <span className="text-[10px] text-slate-400 font-semibold">{customer.phone}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onAddPayment} className="h-8 px-3 rounded-lg bg-violet-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-violet-700 transition-colors shadow-sm">
              <Plus size={13} /> Receive Payment
            </button>
            <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400"><X size={15} /></button>
          </div>
        </div>

        {/* Warning Banners */}
        {isExceeded && (
          <div className="mx-6 mt-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex gap-3 items-start animate-pulse flex-shrink-0">
            <ShieldAlert className="text-rose-600 shrink-0 mt-0.5" size={16} />
            <div>
              <h4 className="text-[10px] font-black text-rose-800 uppercase tracking-wide">Credit Limit Exceeded</h4>
              <p className="text-[10px] text-rose-600 font-medium mt-0.5">
                Customer has exceeded limit of {fmtINR(limit)} by {fmtINR(outstanding - limit)}. Require authorization for credit billing.
              </p>
            </div>
          </div>
        )}

        {/* Content Area */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 gap-4">
            
            {/* Customer Details Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Customer Details</h4>
              <div className="space-y-1.5 text-xs text-slate-700">
                <p className="flex items-center gap-2 font-semibold">
                  <span className="w-4 text-slate-400">👤</span> {customer.name}
                </p>
                <p className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="w-4 text-slate-400">📞</span> {customer.phone}
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-4 text-slate-400">📍</span> {customer.address || "No Address Provided"}
                </p>
                <p className="flex items-center gap-2 text-emerald-700 font-bold">
                  <span className="w-4 text-slate-400">📄</span> GSTIN: {customer.gstNumber || "N/A"}
                </p>
              </div>
            </div>

            {/* Financial Overview Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Financial Overview</h4>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Credit Limit:</span>
                  <span className="font-bold text-slate-800">{limit > 0 ? fmtINR(limit) : "No Limit"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Outstanding:</span>
                  <span className={`font-extrabold ${outstanding > 0 ? "text-rose-600" : "text-slate-900"}`}>
                    {fmtINR(outstanding)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Available Credit:</span>
                  <span className={`font-extrabold ${availableCredit < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                    {limit > 0 ? fmtINR(availableCredit) : "—"}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Credit Status:</span>
                  <span className={`font-bold px-1.5 py-0.5 rounded text-[9px] ${
                    creditStatus === "Within Limit" ? "bg-emerald-100 text-emerald-800" :
                    creditStatus === "Near Limit" ? "bg-amber-100 text-amber-800" :
                    creditStatus === "Limit Exceeded" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"
                  }`}>
                    {creditStatus}
                  </span>
                </div>
                <div className="h-px bg-slate-200 my-1" />
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">Total Sales Volume:</span>
                  <span className="font-semibold text-slate-900">{fmtINR(metrics.totalSales)}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">Total Payments:</span>
                  <span className="font-semibold text-emerald-600">{fmtINR(metrics.totalPaid)}</span>
                </div>
              </div>
            </div>

          </div>

          {/* Navigation Tabs */}
          <div className="flex border-b border-slate-200 bg-white overflow-x-auto">
            {([
              { id: "ledger", label: "Credit Ledger", count: custLedger.length },
              { id: "sales-history", label: "Sales History", count: custSales.length },
              { id: "sales-returns", label: "Returns & Refunds", count: custReturns.length },
              { id: "payment-history", label: "Payment History", count: custPayments.length },
              { id: "followups", label: "Follow-ups", count: custFollowups.length },
              { id: "communications", label: "Communications", count: custComms.length },
            ] as const).map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`flex-1 min-w-max px-3 text-center py-2.5 border-b-2 text-xs font-bold transition-all ${
                  tab === t.id ? "border-slate-900 text-slate-900" : "border-transparent text-slate-400 hover:text-slate-600"
                }`}
              >
                {t.label}
                <span className="ml-1 text-[9px] opacity-75 font-normal">({t.count})</span>
              </button>
            ))}
          </div>

          {/* Tab Contents */}
          <div className="min-h-56 bg-white border border-slate-100 rounded-xl overflow-hidden shadow-xs">
            
            {/* LEDGER TAB */}
            {tab === "ledger" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2.5 px-3 text-left">Date</th>
                      <th className="py-2.5 text-left">Type</th>
                      <th className="py-2.5 text-left">Reference</th>
                      <th className="py-2.5 text-left">Description</th>
                      <th className="py-2.5 text-right">Debit (+)</th>
                      <th className="py-2.5 text-right">Credit (-)</th>
                      <th className="py-2.5 text-right px-3">Running Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {custLedger.length === 0 && (
                      <tr><td colSpan={7} className="py-8 text-center text-slate-400 font-medium">No ledger transactions recorded yet.</td></tr>
                    )}
                    {custLedger.map((l: any) => (
                      <tr key={l.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2.5 px-3 font-mono text-slate-500">{formatDateStr(l.date)}</td>
                        <td className="py-2.5 text-slate-600 font-bold">{l.referenceType || "Transaction"}</td>
                        <td className="py-2.5 font-mono text-slate-700 font-bold">{l.referenceNo || "—"}</td>
                        <td className="py-2.5 text-slate-600">{l.description || "—"}</td>
                        <td className="py-2.5 text-right text-rose-600 font-bold">{(l.debit || 0) > 0 ? fmtINR(l.debit) : "—"}</td>
                        <td className="py-2.5 text-right text-emerald-600 font-bold">{(l.credit || 0) > 0 ? fmtINR(l.credit) : "—"}</td>
                        <td className="py-2.5 text-right px-3 font-black text-slate-900">{fmtINR(l.balance || 0)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* SALES HISTORY TAB */}
            {tab === "sales-history" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2.5 px-3 text-left">Invoice No</th>
                      <th className="py-2.5 text-left">Date</th>
                      <th className="py-2.5 text-right">Total</th>
                      <th className="py-2.5 text-center">Mode</th>
                      <th className="py-2.5 text-center">Status</th>
                      <th className="py-2.5 text-left">Cashier</th>
                      <th className="py-2.5 text-center px-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {custSales.length === 0 && (
                      <tr><td colSpan={7} className="py-8 text-center text-slate-400 font-medium">No sales transactions found.</td></tr>
                    )}
                    {custSales.map((s: any) => (
                      <tr key={s.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2.5 px-3 font-mono text-slate-900 font-bold">{s.invoiceNumber}</td>
                        <td className="py-2.5 text-slate-500">{formatDateStr(s.date)}</td>
                        <td className="py-2.5 text-right font-black text-slate-900">{fmtINR(s.total || 0)}</td>
                        <td className="py-2.5 text-center">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${s.paymentMode === "Credit" ? "bg-amber-50 border-amber-200 text-amber-700" : "bg-emerald-50 border-emerald-200 text-emerald-700"}`}>
                            {s.paymentMode}
                          </span>
                        </td>
                        <td className="py-2.5 text-center">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${s.status === "Completed" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                            {s.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-slate-600 text-[10px]">{s.cashierName || "Cashier"}</td>
                        <td className="py-2.5 text-center px-3">
                          <button
                            onClick={() => setSelectedSale(s)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-slate-700 text-[10px] font-bold flex items-center gap-1 mx-auto"
                          >
                            <Eye size={11} /> View Detail
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* SALES RETURNS TAB */}
            {tab === "sales-returns" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2.5 px-3 text-left">Return No</th>
                      <th className="py-2.5 text-left">Original Invoice</th>
                      <th className="py-2.5 text-left">Date</th>
                      <th className="py-2.5 text-left">Reason</th>
                      <th className="py-2.5 text-right">Return Amount</th>
                      <th className="py-2.5 text-center">Refund Method</th>
                      <th className="py-2.5 text-center px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {custReturns.length === 0 && (
                      <tr><td colSpan={7} className="py-8 text-center text-slate-400 font-medium">No sales returns recorded.</td></tr>
                    )}
                    {custReturns.map((r: any) => (
                      <tr key={r.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2.5 px-3 font-mono text-slate-900 font-bold">{r.returnNumber}</td>
                        <td className="py-2.5 font-mono text-slate-700 font-bold">{r.sale?.invoiceNumber || "—"}</td>
                        <td className="py-2.5 text-slate-500">{formatDateStr(r.returnDate || r.createdAt)}</td>
                        <td className="py-2.5 text-slate-600">{r.returnReason}</td>
                        <td className="py-2.5 text-right font-black text-rose-600">{fmtINR(r.grandTotal || 0)}</td>
                        <td className="py-2.5 text-center text-slate-700 font-semibold">{r.refundMethod}</td>
                        <td className="py-2.5 text-center px-3">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            r.status === "Posted" || r.status === "Approved" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                            r.status === "Cancelled" ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-amber-50 text-amber-700"
                          }`}>
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* PAYMENT HISTORY TAB */}
            {tab === "payment-history" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2.5 px-3 text-left">Payment Ref</th>
                      <th className="py-2.5 text-left">Date</th>
                      <th className="py-2.5 text-left">Method</th>
                      <th className="py-2.5 text-right">Amount</th>
                      <th className="py-2.5 text-left px-3">Notes / Ref</th>
                      <th className="py-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {custPayments.length === 0 && (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-medium">No payments recorded yet.</td></tr>
                    )}
                    {custPayments.map((p: any) => (
                      <tr key={p.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2.5 px-3 font-mono text-slate-900 font-bold">{p.paymentNumber}</td>
                        <td className="py-2.5 text-slate-500 font-mono">{formatDateStr(p.date)}</td>
                        <td className="py-2.5">
                          <span className="inline-flex items-center gap-1 bg-emerald-50 border border-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full text-[9px] font-bold">
                            {METHOD_ICONS[p.method] || null}{p.method}
                          </span>
                        </td>
                        <td className="py-2.5 text-right font-extrabold text-emerald-700">{fmtINR(p.amount || 0)}</td>
                        <td className="py-2.5 font-mono text-slate-500 px-3 truncate max-w-44">{p.notes || p.referenceNo || "—"}</td>
                        <td className="py-2.5 text-center">
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700">
                            {p.status || "Completed"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* FOLLOW-UPS TAB */}
            {tab === "followups" && (
              <div className="p-4 space-y-3 font-sans">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold text-slate-500 uppercase">Scheduled Reminders & Follow-ups</p>
                  <button
                    onClick={() => setShowFollowupModal(true)}
                    className="px-2.5 py-1 bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-bold rounded-lg flex items-center gap-1"
                  >
                    <Plus size={11} /> Schedule Follow-up
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                        <th className="py-2 px-3 text-left">Title</th>
                        <th className="py-2 text-left">Type</th>
                        <th className="py-2 text-left">Scheduled Date</th>
                        <th className="py-2 text-left">Assigned To</th>
                        <th className="py-2 text-center">Status</th>
                        <th className="py-2 text-center px-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                      {custFollowups.length === 0 && (
                        <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-medium">No follow-up reminders scheduled.</td></tr>
                      )}
                      {custFollowups.map((f: any) => (
                        <tr key={f.id} className="hover:bg-slate-50/50 font-sans">
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-slate-900">{f.title}</p>
                            {f.description && <p className="text-[10px] text-slate-500 font-normal">{f.description}</p>}
                          </td>
                          <td className="py-2.5">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              {f.type}
                            </span>
                          </td>
                          <td className="py-2.5 text-slate-600 font-mono">{formatDateStr(f.followupDate)}</td>
                          <td className="py-2.5 text-slate-500 text-[10px]">{f.createdByName || "System"}</td>
                          <td className="py-2.5 text-center">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              f.status === "Completed" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                              f.status === "Cancelled" ? "bg-rose-50 text-rose-700 border border-rose-200" : "bg-amber-50 text-amber-700 border border-amber-200"
                            }`}>
                              {f.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-center px-3">
                            <button
                              onClick={async () => {
                                const newStatus = f.status === "Completed" ? "Pending" : "Completed";
                                await fetch(`/api/customers/${customer.id}/followups/${f.id}`, {
                                  method: "PATCH",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ status: newStatus }),
                                });
                                if (onReloadProfile) onReloadProfile();
                              }}
                              className="px-2 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-[9px] font-bold rounded"
                            >
                              {f.status === "Completed" ? "Mark Pending" : "Mark Done"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* COMMUNICATIONS TAB */}
            {tab === "communications" && (
              <div className="p-4 space-y-3 font-sans">
                <p className="text-[11px] font-bold text-slate-500 uppercase">Customer Communication History</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                        <th className="py-2 px-3 text-left">Channel</th>
                        <th className="py-2 text-left">Subject / Note</th>
                        <th className="py-2 text-left">Message Content</th>
                        <th className="py-2 text-left">Sent By</th>
                        <th className="py-2 text-left">Timestamp</th>
                        <th className="py-2 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                      {custComms.length === 0 && (
                        <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-medium">No communication history logged.</td></tr>
                      )}
                      {custComms.map((c: any) => (
                        <tr key={c.id} className="hover:bg-slate-50/50 font-sans">
                          <td className="py-2.5 px-3">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                              c.channel === "WhatsApp" ? "bg-emerald-50 text-emerald-700 border-emerald-200" :
                              c.channel === "Email" ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-purple-50 text-purple-700 border-purple-200"
                            }`}>
                              {c.channel}
                            </span>
                          </td>
                          <td className="py-2.5 font-bold text-slate-900">{c.subject || "Direct Message"}</td>
                          <td className="py-2.5 text-slate-600 truncate max-w-xs">{c.message}</td>
                          <td className="py-2.5 text-slate-500 text-[10px]">{c.createdByName || "System"}</td>
                          <td className="py-2.5 text-slate-500 font-mono text-[10px]">{formatDateStr(c.createdAt)}</td>
                          <td className="py-2.5 text-center">
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700">
                              {c.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

          </div>
        </div>

        {/* Schedule Followup Modal */}
        {showFollowupModal && (
          <FollowupModal
            customer={customer}
            onClose={() => setShowFollowupModal(false)}
            onSave={async (data) => {
              try {
                await fetch(`/api/customers/${customer.id}/followups`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(data),
                });
                setShowFollowupModal(false);
                if (onReloadProfile) onReloadProfile();
              } catch (e) {
                console.error("Failed to save follow-up:", e);
              }
            }}
          />
        )}

        {/* Footer actions for Statement / Printing */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2 flex-shrink-0">
          <button onClick={handlePrintLedger} className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 bg-white shadow-xs">
            <Printer size={13} className="text-slate-400" /> Print Statement
          </button>
          <button onClick={handleExportCSV} className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 bg-white shadow-xs">
            <Download size={13} className="text-emerald-600" /> Export Excel
          </button>
          <button onClick={handleWhatsAppShare} className="h-8 px-3 rounded-lg border border-emerald-200 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 flex items-center gap-1.5 bg-white shadow-xs">
            <Send size={13} className="text-emerald-500" /> WhatsApp Statement
          </button>
        </div>

      </div>

      {/* Sale Detail Modal */}
      {selectedSale && (
        <SaleDetailModal sale={selectedSale} onClose={() => setSelectedSale(null)} />
      )}
    </div>
  );
}

// ─── Main Page ─────────────────────────────────────────────────────────────
export default function CustomersPage() {
  return (
    <PermissionGuard permission="customers.view">
      <CustomersPageContent />
    </PermissionGuard>
  );
}

function CustomersPageContent() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastType, setToastType] = useState<"success" | "error">("success");

  // Search + filter state
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterCredit, setFilterCredit] = useState(false);
  const [filterOverdue, setFilterOverdue] = useState(false);
  const [quickFilter, setQuickFilter] = useState<"all" | "outstanding" | "overdue" | "nearLimit" | "totalLimit">("all");

  // Modals / Drawer State
  const [profileCustomer, setProfileCustomer] = useState<Customer | null>(null);
  const [formCustomer, setFormCustomer] = useState<Customer | null | "new">(null);
  const [paymentCustomer, setPaymentCustomer] = useState<Customer | null>(null);

  const [profileDetails, setProfileDetails] = useState<any>(null);

  useEffect(() => {
    if (profileCustomer) {
      const loadProfile = async () => {
        try {
          const res = await fetch(`/api/customers/${profileCustomer.id}`);
          if (res.ok) {
            const data = await res.json();
            setProfileDetails(data);
          }
        } catch (e) {
          console.error("Failed to load customer profile details:", e);
        }
      };
      loadProfile();
    } else {
      setProfileDetails(null);
    }
  }, [profileCustomer]);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToastMsg(msg);
    setToastType(type);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // Fetch customers from database
  const fetchCustomers = async (s = search, type = filterType, status = filterStatus) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (s) params.append("search", s);
      if (type !== "All") params.append("type", type);
      if (status !== "All") params.append("status", status);
      const res = await fetch(`/api/customers?${params}`);
      if (!res.ok) throw new Error("Failed to load customers");
      const data = await res.json();
      setCustomers(data);
    } catch (err: any) {
      showToast(err.message || "Could not fetch customers", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  // Summary stats for credit dashboard
  const stats = useMemo(() => {
    const totalLimit = customers.reduce((s, c) => s + (c.creditLimit || 0), 0);
    const totalOutstanding = customers.reduce((s, c) => s + (c.outstandingCredit || 0), 0);
    const totalAvailable = customers.reduce((s, c) => s + Math.max(0, (c.creditLimit || 0) - (c.outstandingCredit || 0)), 0);
    const overdueCount = customers.filter(c => (c.outstandingCredit || 0) > 0 && (c.creditLimit || 0) > 0 && ((c.outstandingCredit || 0) / (c.creditLimit || 0)) >= 0.9).length;
    const nearLimitCount = customers.filter(c => (c.creditLimit || 0) > 0 && ((c.outstandingCredit || 0) / (c.creditLimit || 0)) >= 0.7 && ((c.outstandingCredit || 0) / (c.creditLimit || 0)) < 0.9).length;

    return { totalLimit, totalOutstanding, totalAvailable, overdueCount, nearLimitCount };
  }, [customers]);

  // Filtered list
  const filtered = useMemo(() => {
    return customers.filter(c => {
      const matchSearch = c.name.toLowerCase().includes(search.toLowerCase()) ||
        c.phone.includes(search) || (c.address || "").toLowerCase().includes(search.toLowerCase());
      const matchType = filterType === "All" || c.customerType === filterType;
      const matchStatus = filterStatus === "All" || c.status === filterStatus;

      const limit = c.creditLimit || 0;
      const outstanding = c.outstandingCredit || 0;
      const usage = limit > 0 ? (outstanding / limit) : 0;
      
      const matchQuick =
        quickFilter === "all" ? true :
        quickFilter === "totalLimit" ? limit > 0 :
        quickFilter === "outstanding" ? outstanding > 0 :
        quickFilter === "overdue" ? (outstanding > 0 && limit > 0 && usage >= 0.9) :
        quickFilter === "nearLimit" ? (limit > 0 && usage >= 0.7 && usage < 0.9) : true;

      const matchCredit = !filterCredit || outstanding > 0;
      const matchOverdue = !filterOverdue || (outstanding > 0 && limit > 0 && usage >= 0.9);

      return matchSearch && matchType && matchStatus && matchCredit && matchOverdue && matchQuick;
    });
  }, [customers, search, filterType, filterStatus, filterCredit, filterOverdue, quickFilter]);

  // Handlers
  const handleSavePayment = async (paymentData: Omit<CustomerPayment, "id">) => {
    try {
      const res = await fetch(`/api/customers/${paymentData.customerId}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method: paymentData.method,
          amount: paymentData.amount,
          referenceNo: paymentData.reference,
          note: paymentData.note,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Payment failed");
      showToast(`Payment of ₹${paymentData.amount.toFixed(2)} recorded successfully`);
      setPaymentCustomer(null);
      await fetchCustomers();
    } catch (err: any) {
      showToast(err.message || "Failed to record payment", "error");
    }
  };

  const handleToggleStatus = async (cust: Customer) => {
    const newStatus = cust.status === "Active" ? "Inactive" : "Active";
    try {
      const res = await fetch(`/api/customers/${cust.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (!res.ok) throw new Error("Failed to update status");
      showToast(`Customer '${cust.name}' is now ${newStatus}`);
      await fetchCustomers();
    } catch (err: any) {
      showToast(err.message || "Failed to update status", "error");
    }
  };

  const handleSaveCustomer = async (data: any) => {
    try {
      if (formCustomer === "new") {
        const res = await fetch("/api/customers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to create customer");
        showToast(`Customer '${json.name}' added successfully`);
      } else if (formCustomer) {
        const res = await fetch(`/api/customers/${(formCustomer as Customer).id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to update customer");
        showToast(`Customer updated successfully`);
      }
      setFormCustomer(null);
      await fetchCustomers();
    } catch (err: any) {
      showToast(err.message || "Failed to save customer", "error");
    }
  };

  const handleDelete = async (id: string | number) => {
    if (confirm("Remove this customer from the database?")) {
      try {
        const res = await fetch(`/api/customers/${id}`, { method: "DELETE" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to delete");
        showToast(json.message || "Customer removed");
        await fetchCustomers();
      } catch (err: any) {
        showToast(err.message || "Failed to delete customer", "error");
      }
    }
  };

  const handleExport = () => {
    const hdr = ["ID","Name","Phone","Address","Type","Credit Limit","Outstanding","Total Purchases","Total Paid","Status"];
    const rows = customers.map(c => [c.id,c.name,c.phone,c.address,c.customerType,c.creditLimit,c.outstandingCredit,c.totalPurchases,c.totalPaid,c.status]);
    const csv = [hdr, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = "billmaster_customers.csv"; document.body.appendChild(a); a.click(); a.remove();
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Customer Management" subtitle="Manage customers, Khata accounts, credit limits, payments and ledger.">
          <button onClick={() => {}} className="h-8 px-3.5 rounded-lg border border-slate-200 text-[11.5px] font-semibold text-slate-500 hover:bg-slate-50 bg-white">
              Import
            </button><button onClick={handleExport} className="h-8 px-3.5 rounded-lg border border-slate-200 text-[11.5px] font-semibold text-slate-500 hover:bg-slate-50 bg-white">
              Export
            </button><button onClick={() => setFormCustomer("new")} className="h-8 px-4 rounded-lg bg-violet-600 text-white text-[11.5px] font-bold hover:bg-violet-700 transition-all active:scale-95">
              Add Customer
            </button>
        </PageHeader>
        <div className="bm-page-body">


        {/* ── KPI Strip (elegant minimal) ─────────────────────────────────── */}
        <div className="bm-stats bm-kpis">
          <button
            onClick={() => setQuickFilter(quickFilter === "totalLimit" ? "all" : "totalLimit")}
            className={`text-left pr-7 ${quickFilter === "totalLimit" ? "opacity-100" : "opacity-90 hover:opacity-100"}`}
          >
            <div className="text-[10.5px] text-slate-400 font-semibold uppercase tracking-wider mb-1.5">Total Limit Issued</div>
            <div className="text-[22px] font-bold text-slate-900 tracking-tight">{fmtINR(stats.totalLimit)}</div>
          </button>
          <span className="w-px bg-slate-200 mx-0" />
          <button
            onClick={() => setQuickFilter(quickFilter === "outstanding" ? "all" : "outstanding")}
            className={`text-left px-7 ${quickFilter === "outstanding" ? "opacity-100" : "opacity-90 hover:opacity-100"}`}
          >
            <div className="text-[10.5px] text-slate-400 font-semibold uppercase tracking-wider mb-1.5">Outstanding</div>
            <div className="text-[22px] font-bold text-rose-600 tracking-tight">{fmtINR(stats.totalOutstanding)}</div>
          </button>
          <span className="w-px bg-slate-200 mx-0" />
          <div className="text-left px-7">
            <div className="text-[10.5px] text-slate-400 font-semibold uppercase tracking-wider mb-1.5">Available Credit</div>
            <div className="text-[22px] font-bold text-emerald-700 tracking-tight">{fmtINR(stats.totalAvailable)}</div>
          </div>
          <span className="w-px bg-slate-200 mx-0" />
          <button
            onClick={() => setQuickFilter(quickFilter === "overdue" ? "all" : "overdue")}
            className={`text-left px-7 ${quickFilter === "overdue" ? "opacity-100" : "opacity-90 hover:opacity-100"}`}
          >
            <div className="text-[10.5px] text-slate-400 font-semibold uppercase tracking-wider mb-1.5">Overdue</div>
            <div className="text-[22px] font-bold text-rose-600 tracking-tight">{stats.overdueCount}</div>
          </button>
          <span className="w-px bg-slate-200 mx-0" />
          <button
            onClick={() => setQuickFilter(quickFilter === "nearLimit" ? "all" : "nearLimit")}
            className={`text-left pl-7 ${quickFilter === "nearLimit" ? "opacity-100" : "opacity-90 hover:opacity-100"}`}
          >
            <div className="text-[10.5px] text-slate-400 font-semibold uppercase tracking-wider mb-1.5">Near Limit</div>
            <div className="text-[22px] font-bold text-slate-900 tracking-tight">{stats.nearLimitCount}</div>
          </button>
        </div>

        {/* Quick filter pill */}
        {quickFilter !== "all" && (
          <div className="flex items-center gap-2 font-sans">
            <span className="text-xs text-slate-500 font-semibold">Filtered by:</span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-violet-600 text-white rounded-full text-[11px] font-bold shadow-xs">
              {quickFilter === "totalLimit" ? "Has Active Credit Limit" :
               quickFilter === "outstanding" ? "Has Outstanding Credit" :
               quickFilter === "overdue" ? "Overdue Customers (Outstanding ≥ 90%)" :
               quickFilter === "nearLimit" ? "Near Credit Limit (70% - 90%)" : ""}
              <button onClick={() => setQuickFilter("all")} className="hover:text-violet-200"><X size={10} /></button>
            </span>
          </div>
        )}

        {/* ── Search & Filters ─────────────────────────────────────────── */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input type="text" value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, mobile, address..."
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500" />
          </div>

          <select value={filterType} onChange={e => setFilterType(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500">
            <option value="All">All Types</option>
            <option>Retail</option><option>Wholesale</option><option>Credit</option>
          </select>

          <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500">
            <option value="All">All Statuses</option>
            <option>Active</option><option>Inactive</option>
          </select>

          <button onClick={() => setFilterCredit(v => !v)}
            className={`h-9 px-3.5 rounded-lg border text-[11.5px] font-semibold transition-colors ${filterCredit ? "bg-rose-600 text-white border-rose-600" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
            Credit Only
          </button>

          <button onClick={() => setFilterOverdue(v => !v)}
            className={`h-9 px-3.5 rounded-lg border text-[11.5px] font-semibold transition-colors ${filterOverdue ? "bg-amber-500 text-white border-amber-500" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
            Overdue Only
          </button>

          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {filtered.length} / {customers.length} customers
          </span>
        </div>

        {/* ── Customers Table ───────────────────────────────────────────── */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden font-sans">
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px] border-collapse">
              <thead>
                <tr className="text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                  <th className="pt-4 pb-3 px-5 text-left border-b border-slate-200">Customer</th>
                  <th className="pt-4 pb-3 text-left border-b border-slate-200">Type</th>
                  <th className="pt-4 pb-3 text-right border-b border-slate-200">Credit Limit</th>
                  <th className="pt-4 pb-3 text-right border-b border-slate-200">Outstanding</th>
                  <th className="pt-4 pb-3 text-center border-b border-slate-200">Credit Health</th>
                  <th className="pt-4 pb-3 text-center border-b border-slate-200">Status</th>
                  <th className="pt-4 pb-3 px-5 text-center border-b border-slate-200">Actions</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {filtered.map(c => {
                  const limit = c.creditLimit || 0;
                  const outstanding = c.outstandingCredit || 0;
                  const usage = limit > 0 ? (outstanding / limit) * 100 : 0;
                  const isExceeded = limit > 0 && outstanding > limit;
                  const isOverdue = limit > 0 && usage >= 90;
                  const isNearLimit = limit > 0 && usage >= 70 && usage < 90;
                  const custCode = (c as any).customerCode || `CUST-${String(c.id).slice(0, 5).toUpperCase()}`;

                  const healthColor = isExceeded || isOverdue ? "#e11d48" : isNearLimit ? "#d97706" : "#10b981";
                  const healthPct = Math.min(usage, 100);

                  return (
                    <tr key={c.id} className="border-b border-slate-100 last:border-b-0 hover:bg-slate-50/40 transition-colors">

                      {/* Customer — avatar, code, name, contact, GST */}
                      <td className="py-3.5 px-5">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center font-bold text-[11px] flex-shrink-0">
                            {c.name?.charAt(0) || "?"}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="font-bold text-slate-900 text-[13px]">{c.name}</p>
                              <span className="text-[9px] font-mono font-semibold text-slate-400">{custCode}</span>
                            </div>
                            <p className="text-[11px] text-slate-400 font-medium mt-0.5">
                              {c.phone}{(c as any).email ? ` · ${(c as any).email}` : ""}{c.gstNumber ? ` · GST ${c.gstNumber}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Type — plain text, no badge */}
                      <td className="py-3.5 text-[12px] text-slate-500 font-medium">
                        {c.customerType}
                      </td>

                      {/* Credit Limit */}
                      <td className="py-3.5 text-right font-bold text-slate-900">
                        {limit > 0 ? fmtINR(limit) : <span className="text-slate-400 font-medium">—</span>}
                      </td>

                      {/* Outstanding */}
                      <td className="py-3.5 text-right">
                        {outstanding > 0 ? (
                          <span className={`font-bold ${isExceeded || isOverdue ? "text-rose-600" : "text-slate-900"}`}>{fmtINR(outstanding)}</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold text-[12px]">Cleared</span>
                        )}
                      </td>

                      {/* Credit Health — thin meter + % */}
                      <td className="py-3.5 text-center">
                        {limit > 0 ? (
                          <div className="flex items-center justify-center gap-2">
                            <div className="w-[50px] h-[3px] rounded-full bg-slate-100 overflow-hidden">
                              <div className="h-full rounded-full" style={{ width: `${Math.max(healthPct, 4)}%`, backgroundColor: healthColor }} />
                            </div>
                            <span className="text-[11px] font-semibold" style={{ color: healthColor }}>{usage.toFixed(0)}%</span>
                          </div>
                        ) : (
                          <span className="text-slate-300 text-[11px]">—</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 text-center">
                        <button
                          onClick={() => handleToggleStatus(c)}
                          title="Click to toggle status"
                          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-500 hover:text-slate-700"
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${c.status === "Active" ? "bg-violet-600" : "bg-slate-300"}`} />
                          {c.status}
                        </button>
                      </td>

                      {/* Actions — plain text links */}
                      <td className="py-3.5 px-5 text-center">
                        <div className="flex items-center justify-center gap-4 text-[11.5px] font-semibold text-slate-400">
                          <button onClick={() => setProfileCustomer(c)} className="hover:text-slate-700">View</button>
                          <button onClick={() => setFormCustomer(c)} className="hover:text-violet-600">Edit</button>
                          <button onClick={() => setPaymentCustomer(c)} className="hover:text-emerald-600">Pay</button>
                          <button onClick={() => handleDelete(c.id)} className="hover:text-rose-600">Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-16 text-center">
                      <div className="flex flex-col items-center gap-2">
                        <Users size={28} className="text-slate-300" />
                        <p className="text-slate-400 text-xs font-semibold">No customers match your filters.</p>
                        <button onClick={() => setFormCustomer("new")} className="text-xs text-emerald-600 font-bold hover:underline flex items-center gap-1">
                          <Plus size={12} /> Add your first customer
                        </button>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Table footer */}
          <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between flex-wrap gap-2">
            <p className="text-[10.5px] text-slate-400 font-semibold">
              Showing <span className="text-slate-900 font-black">{filtered.length}</span> of {customers.length} customers
            </p>
            <div className="flex items-center gap-3 text-[10.5px] font-bold">
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />Exceeded / Critical</span>
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-orange-400" />Warning Zone</span>
              <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Healthy</span>
            </div>
          </div>
        </div>

        </div>
      </div>

      {/* ── Customer Profile Right-Side Drawer ───────────────────────────── */}
      {profileCustomer && (
        <CustomerProfile
          customer={profileCustomer}
          profileDetails={profileDetails}
          onClose={() => setProfileCustomer(null)}
          onAddPayment={() => {
            setPaymentCustomer(profileCustomer);
            setProfileCustomer(null);
          }}
          onReloadProfile={async () => {
            try {
              const res = await fetch(`/api/customers/${profileCustomer.id}`);
              if (res.ok) {
                const data = await res.json();
                setProfileDetails(data);
              }
            } catch (e) {
              console.error("Failed to reload profile:", e);
            }
          }}
        />
      )}

      {/* ── Add / Edit Customer Modal ───────────────────────────────────── */}
      {formCustomer !== null && (
        <CustomerFormModal
          customer={formCustomer === "new" ? null : formCustomer}
          onClose={() => setFormCustomer(null)}
          onSave={handleSaveCustomer}
        />
      )}

      {/* ── Record Payment Modal ────────────────────────────────────────── */}
      {paymentCustomer && (
        <PaymentModal
          customer={paymentCustomer}
          onClose={() => setPaymentCustomer(null)}
          onSave={handleSavePayment}
        />
      )}

    </SidebarLayout>
  );
}


