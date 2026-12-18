"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  store,
  Supplier,
  PurchaseOrder,
  SupplierPayment,
  SupplierLedgerEntry,
  Product,
  StockMovement,
  POItem,
  GoodsReceiptNote,
  AuditLog,
  GRNItem
} from "@/lib/store";
import {
  Truck,
  UserPlus,
  Plus,
  Search,
  Download,
  Upload,
  Eye,
  Edit2,
  Trash2,
  IndianRupee,
  AlertTriangle,
  CheckCircle,
  X,
  FileText,
  Calendar,
  Building2,
  ChevronRight,
  TrendingUp,
  PackageCheck,
  PackageOpen,
  ClipboardList,
  Printer,
  Send,
  Boxes,
  MapPin,
  Phone,
  ShieldAlert,
  ListTodo,
  BarChart3,
  RefreshCw
} from "lucide-react";

import { getCachedStoreConfig } from "@/lib/storeConfig";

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

function fmtINR(n: number) {
  return getCurrencySymbol() + " " + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Summary Card Component
// ─── Record Payment Modal ──────────────────────────────────────────────────
function PaymentModal({ supplier, onClose, onSave }: {
  supplier: Supplier;
  onClose: () => void;
  onSave: (payment: Omit<SupplierPayment, "id">) => void;
}) {
  const [method, setMethod] = useState<"Cash" | "UPI" | "Card" | "Bank Transfer">("Bank Transfer");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");

  const outstandingAmt = supplier.outstandingPayable || 0;
  const paymentAmt = parseFloat(amount) || 0;
  const newOutstanding = Math.max(0, outstandingAmt - paymentAmt);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (isNaN(amt) || amt <= 0) return;
    onSave({
      supplierId: supplier.id,
      date: new Date().toISOString().split("T")[0],
      method,
      amount: amt,
      reference: reference.trim() || `TXN-${Date.now().toString().slice(-6)}`,
      note: note.trim() || `Paid to ${supplier.name}`,
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <IndianRupee size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900 font-sans">Record Repayment</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>
        <div className="p-6 space-y-4 font-sans">
          <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
            <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700 font-black text-sm">
              {supplier.name?.charAt(0) || "?"}
            </div>
            <div>
              <p className="font-bold text-sm text-slate-900">{supplier.name}</p>
              <p className="text-[10px] text-rose-600 font-bold">Outstanding: {fmtINR(outstandingAmt)}</p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {/* Live recalculation box */}
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <p className="text-[9px] text-slate-400 uppercase font-black">Current Outstanding</p>
                <p className="text-xs font-extrabold text-slate-800">{fmtINR(outstandingAmt)}</p>
              </div>
              <div>
                <p className="text-[9px] text-rose-500 uppercase font-black">New Outstanding</p>
                <p className="text-xs font-black text-rose-700">{fmtINR(newOutstanding)}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Repayment Method</label>
              <div className="grid grid-cols-4 gap-2">
                {(["Bank Transfer", "UPI", "Cash", "Card"] as const).map(m => (
                  <button key={m} type="button" onClick={() => setMethod(m)}
                    className={`py-2 rounded-xl border font-bold text-[10px] transition-all flex flex-col items-center gap-1 ${method === m ? "bg-slate-900 border-slate-900 text-white shadow-sm" : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Amount (₹) *</label>
              <input type="number" required min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)}
                placeholder="Enter amount paid"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm font-extrabold focus:outline-none focus:ring-1 focus:ring-violet-500" />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Reference / UTR Number</label>
              <input type="text" value={reference} onChange={e => setReference(e.target.value)}
                placeholder="e.g. UPI-TX12345, NEFT ref..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none" />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Note</label>
              <input type="text" value={note} onChange={e => setNote(e.target.value)}
                placeholder="Optional note..."
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none" />
            </div>

            <div className="flex gap-3 pt-2">
              <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl">Cancel</button>
              <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl transition-all">
                Save Repayment
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

// ─── Add / Edit Supplier Modal ─────────────────────────────────────────────
function SupplierFormModal({ supplier, onClose, onSave }: {
  supplier: Supplier | null;
  onClose: () => void;
  onSave: (s: Partial<Supplier>) => void;
}) {
  const [name, setName] = useState(supplier?.name || "");
  const [phone, setPhone] = useState(supplier?.phone || "");
  const [address, setAddress] = useState(supplier?.address || "");
  const [gst, setGst] = useState(supplier?.gstNumber || "");
  const [type, setType] = useState<"Manufacturer" | "Distributor" | "Wholesaler">(supplier?.supplierType || "Wholesaler");
  const [status, setStatus] = useState<"Active"|"Inactive">(supplier?.status || "Active");
  const [contactPerson, setContactPerson] = useState(supplier?.contactPerson || "");
  const [email, setEmail] = useState(supplier?.email || "");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({ name, phone, address, gstNumber: gst, supplierType: type, status, contactPerson, email });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900 font-sans">{supplier ? "Edit Supplier" : "Add New Supplier"}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs font-sans">
          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">Supplier Name *</label>
            <input required value={name} onChange={e => setName(e.target.value)} placeholder="Anchor, Asian Paints, etc."
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Contact Person</label>
              <input value={contactPerson} onChange={e => setContactPerson(e.target.value)} placeholder="e.g. Ramesh Kumar"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Email Address</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="e.g. info@vendor.com"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Mobile *</label>
              <input required value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit mobile"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">GST Number</label>
              <input value={gst} onChange={e => setGst(e.target.value)} placeholder="Optional GSTIN"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Supplier Type</label>
              <select value={type} onChange={e => setType(e.target.value as any)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold focus:outline-none">
                <option value="Manufacturer">Manufacturer</option>
                <option value="Distributor">Distributor</option>
                <option value="Wholesaler">Wholesaler</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Address</label>
              <input value={address} onChange={e => setAddress(e.target.value)} placeholder="Full factory/office address"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
          </div>
          <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-100">
            <div>
              <p className="text-xs font-bold text-slate-900">Active Status</p>
              <p className="text-[10px] text-slate-400 font-semibold">Inactive suppliers are hidden from active PO selectors</p>
            </div>
            <button type="button" onClick={() => setStatus(s => s === "Active" ? "Inactive" : "Active")}
              className={`w-11 h-6 rounded-full p-1 transition-all ${status === "Active" ? "bg-emerald-500" : "bg-slate-300"}`}>
              <div className={`w-4 h-4 rounded-full bg-white transition-all ${status === "Active" ? "translate-x-5" : "translate-x-0"}`} />
            </button>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl">Cancel</button>
            <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl">
              {supplier ? "Save Changes" : "Add Supplier"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Create Purchase Order Modal ───────────────────────────────────────────
function POModal({ suppliers, products, warehouses = [], onClose, onSave }: {
  suppliers: Supplier[];
  products: Product[];
  warehouses?: any[];
  onClose: () => void;
  onSave: (po: Omit<PurchaseOrder, "id" | "poNumber" | "total" | "subtotal" | "cgst" | "sgst"> & { status: "Draft" | "Pending Approval"; warehouseId?: string }) => void;
}) {
  const [supplierId, setSupplierId] = useState<string>("");
  const [warehouseId, setWarehouseId] = useState<string>(warehouses?.[0]?.id || "");
  const [orderDate, setOrderDate] = useState(new Date().toISOString().split("T")[0]);
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
  const [items, setItems] = useState<{ productId: string; quantity: number; purchasePrice: number; gstRate: number }[]>([
    { productId: "", quantity: 1, purchasePrice: 0, gstRate: 18 }
  ]);

  const activeSuppliers = useMemo(() => suppliers.filter(s => s.status === "Active"), [suppliers]);
  const activeProducts = useMemo(() => products.filter(p => p.status === "Active"), [products]);

  const handleItemProductChange = (index: number, val: string) => {
    const pid = val;
    const prod = products.find(p => p.id === pid);
    if (!prod) return;

    setItems(prev => prev.map((item, idx) => {
      if (idx !== index) return item;
      return {
        ...item,
        productId: pid,
        purchasePrice: prod.purchasePrice || 0,
        gstRate: prod.gstRate || 0
      };
    }));
  };

  const handleItemQtyChange = (index: number, val: string) => {
    const qty = parseFloat(val) || 0;
    setItems(prev => prev.map((item, idx) => idx === index ? { ...item, quantity: qty } : item));
  };

  const handleItemPriceChange = (index: number, val: string) => {
    const price = parseFloat(val) || 0;
    setItems(prev => prev.map((item, idx) => idx === index ? { ...item, purchasePrice: price } : item));
  };

  const handleAddItem = () => {
    setItems(prev => [...prev, { productId: "", quantity: 1, purchasePrice: 0, gstRate: 18 }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length === 1) return;
    setItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const summary = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    items.forEach(item => {
      const lineSub = item.quantity * item.purchasePrice;
      const lineGst = lineSub * (item.gstRate / 100);
      subtotal += lineSub;
      gst += lineGst;
    });
    return { subtotal, total: subtotal + gst, cgst: gst / 2, sgst: gst / 2 };
  }, [items]);

  const handleSubmit = (status: "Draft" | "Pending Approval") => {
    const sid = supplierId;
    const supp = suppliers.find(s => String(s.id) === sid);
    if (!supp) {
      alert("Please select a Supplier.");
      return;
    }
    const cleanItems = items.filter(i => i.productId && i.quantity > 0);
    if (cleanItems.length === 0) {
      alert("Please add at least one valid product item.");
      return;
    }

    const poItems: POItem[] = cleanItems.map(i => {
      const prod = products.find(p => p.id === i.productId)!;
      const lineSub = i.quantity * i.purchasePrice;
      return {
        productId: i.productId as any,
        productName: prod.name,
        sku: prod.sku,
        quantity: i.quantity,
        receivedQuantity: 0,
        purchasePrice: i.purchasePrice,
        gstRate: i.gstRate,
        total: parseFloat((lineSub * (1 + i.gstRate / 100)).toFixed(2))
      };
    });

    const selWarehouse = warehouses.find(w => w.id === warehouseId) || warehouses[0];
    onSave({
      supplierId: sid as any,
      supplierName: supp.name,
      warehouse: selWarehouse?.name || "Main Store",
      warehouseId: warehouseId || selWarehouse?.id,
      orderDate,
      expectedDeliveryDate: expectedDeliveryDate || orderDate,
      items: poItems,
      status
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl border border-slate-100 max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200 font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-slate-700" />
            <h3 className="font-extrabold text-sm text-slate-900">Create Purchase Order</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Metadata */}
          <div className="grid grid-cols-4 gap-4">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Supplier *</label>
              <select value={supplierId} onChange={e => setSupplierId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold focus:outline-none">
                <option value="">Select Supplier</option>
                {activeSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Warehouse *</label>
              <select value={warehouseId} onChange={e => setWarehouseId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold focus:outline-none">
                {warehouses.length > 0 ? (
                  warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)
                ) : (
                  <option value="">Main Store</option>
                )}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Order Date *</label>
              <input type="date" value={orderDate} onChange={e => setOrderDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Expected Delivery</label>
              <input type="date" value={expectedDeliveryDate} onChange={e => setExpectedDeliveryDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none" />
            </div>
          </div>

          {/* Items Grid */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                  <th className="py-2.5 px-4 w-1/2">Product</th>
                  <th className="py-2.5 text-right w-16">Quantity</th>
                  <th className="py-2.5 text-right w-24">Cost (₹)</th>
                  <th className="py-2.5 text-right w-16">GST%</th>
                  <th className="py-2.5 text-right w-24">Total</th>
                  <th className="py-2.5 text-center w-12">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const lineSub = item.quantity * item.purchasePrice;
                  const lineTot = lineSub * (1 + item.gstRate / 100);
                  return (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-2 px-4">
                        <select value={item.productId || ""} onChange={e => handleItemProductChange(idx, e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none">
                          <option value="">Choose product...</option>
                          {activeProducts.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                        </select>
                      </td>
                      <td className="py-2">
                        <input type="number" required min="1" value={item.quantity} onChange={e => handleItemQtyChange(idx, e.target.value)} className="w-full text-right bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none" />
                      </td>
                      <td className="py-2">
                        <input type="number" required min="0.1" step="0.01" value={item.purchasePrice} onChange={e => handleItemPriceChange(idx, e.target.value)} className="w-full text-right bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-semibold focus:outline-none" />
                      </td>
                      <td className="py-2 text-right font-mono text-slate-500 font-semibold px-2">{item.gstRate}%</td>
                      <td className="py-2 text-right font-extrabold text-slate-800 pr-2">{fmtINR(lineTot)}</td>
                      <td className="py-2 text-center">
                        <button type="button" onClick={() => handleRemoveItem(idx)} className="p-1 hover:bg-rose-50 rounded text-rose-500 hover:text-rose-600"><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="bg-slate-50/50 px-4 py-2 border-t border-slate-100">
              <button type="button" onClick={handleAddItem} className="text-emerald-700 font-bold hover:text-emerald-800 flex items-center gap-1"><Plus size={14} /> Add Product Row</button>
            </div>
          </div>

          {/* Pricing Summary */}
          <div className="flex justify-end pt-2">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 w-72 space-y-2">
              <div className="flex justify-between font-semibold text-slate-600"><span>Subtotal:</span><span>{fmtINR(summary.subtotal)}</span></div>
              <div className="flex justify-between text-slate-500"><span>CGST:</span><span>{fmtINR(summary.cgst)}</span></div>
              <div className="flex justify-between text-slate-500"><span>SGST:</span><span>{fmtINR(summary.sgst)}</span></div>
              <div className="h-px bg-slate-200 my-1" />
              <div className="flex justify-between font-black text-sm text-slate-900"><span>Grand Total:</span><span>{fmtINR(summary.total)}</span></div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl flex justify-between flex-shrink-0">
          <button type="button" onClick={onClose} className="border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs py-2 px-4 rounded-xl">Cancel</button>
          <div className="flex gap-2">
            <button type="button" onClick={() => handleSubmit("Draft")} className="border border-slate-900 text-slate-900 font-bold text-xs py-2 px-4 rounded-xl hover:bg-slate-50">Save as Draft</button>
            <button type="button" onClick={() => handleSubmit("Pending Approval")} className="bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2 px-4 rounded-xl transition-all">Submit for Approval</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Direct Purchase Entry Modal ───────────────────────────────────────────
function DirectPurchaseModal({ suppliers, products, onClose, onSave }: {
  suppliers: Supplier[];
  products: Product[];
  onClose: () => void;
  onSave: (purchase: {
    supplierId: string;
    warehouse: string;
    invoiceNo: string;
    invoiceDate: string;
    isPaid: boolean;
    items: {
      productId: string;
      quantity: number;
      purchasePrice: number;
      gstRate: number;
      batch: string;
      expiry: string;
    }[];
  }) => void;
}) {
  const [supplierId, setSupplierId] = useState<string>("");
  const [warehouse, setWarehouse] = useState<string>("Main Store");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().split("T")[0]);
  const [isPaid, setIsPaid] = useState<boolean>(false);
  const [items, setItems] = useState<{ productId: string; quantity: number; purchasePrice: number; gstRate: number; batch: string; expiry: string }[]>([
    { productId: "", quantity: 1, purchasePrice: 0, gstRate: 18, batch: `B-${Date.now().toString().slice(-4)}`, expiry: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0] }
  ]);

  const activeSuppliers = useMemo(() => suppliers.filter(s => s.status === "Active"), [suppliers]);
  const activeProducts = useMemo(() => products.filter(p => p.status === "Active"), [products]);

  const handleItemProductChange = (index: number, val: string) => {
    const pid = val;
    const prod = products.find(p => p.id === pid);
    if (!prod) return;

    setItems(prev => prev.map((item, idx) => {
      if (idx !== index) return item;
      return {
        ...item,
        productId: pid,
        purchasePrice: prod.purchasePrice || 0,
        gstRate: prod.gstRate || 0
      };
    }));
  };

  const handleItemValueChange = (index: number, field: string, val: string) => {
    setItems(prev => prev.map((item, idx) => {
      if (idx !== index) return item;
      return { ...item, [field]: val };
    }));
  };

  const handleAddItem = () => {
    setItems(prev => [...prev, { productId: "", quantity: 1, purchasePrice: 0, gstRate: 18, batch: `B-${Date.now().toString().slice(-4)}`, expiry: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0] }]);
  };

  const handleRemoveItem = (index: number) => {
    if (items.length === 1) return;
    setItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const summary = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    items.forEach(item => {
      const qty = parseFloat(item.quantity as any) || 0;
      const price = parseFloat(item.purchasePrice as any) || 0;
      const lineSub = qty * price;
      const lineGst = lineSub * (item.gstRate / 100);
      subtotal += lineSub;
      gst += lineGst;
    });
    return { subtotal, total: subtotal + gst, cgst: gst / 2, sgst: gst / 2 };
  }, [items]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = supplierId;
    if (!sid) {
      alert("Please select a Supplier.");
      return;
    }
    const cleanItems = items.filter(i => i.productId && (parseFloat(i.quantity as any) || 0) > 0);
    if (cleanItems.length === 0) {
      alert("Please add at least one valid product item.");
      return;
    }

    onSave({
      supplierId: sid,
      warehouse,
      invoiceNo: invoiceNo.trim() || `DPUR-${Date.now().toString().slice(-5)}`,
      invoiceDate,
      isPaid,
      items: cleanItems.map(i => ({
        productId: i.productId,
        quantity: parseFloat(i.quantity as any) || 0,
        purchasePrice: parseFloat(i.purchasePrice as any) || 0,
        gstRate: i.gstRate,
        batch: i.batch || "B-GEN",
        expiry: i.expiry || "N/A"
      }))
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl border border-slate-100 max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200 font-sans">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-2">
            <PackageOpen size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900">Direct Purchase Entry</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {/* Metadata */}
          <div className="grid grid-cols-5 gap-3">
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Supplier *</label>
              <select value={supplierId} onChange={e => setSupplierId(e.target.value)} required className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold focus:outline-none">
                <option value="">Select Supplier</option>
                {activeSuppliers.map(s => <option key={s.id} value={s.id}>{s.name} ({s.supplierType || "Wholesaler"})</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Warehouse *</label>
              <select value={warehouse} onChange={e => setWarehouse(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-semibold focus:outline-none">
                <option>Main Store</option>
                <option>Warehouse A</option>
                <option>Warehouse B</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Invoice Number *</label>
              <input type="text" required value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} placeholder="e.g. INV-9021" className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Invoice Date *</label>
              <input type="date" required value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Payment Status</label>
              <div className="flex items-center gap-1.5 pt-1.5">
                <button type="button" onClick={() => setIsPaid(true)} className={`flex-1 py-1.5 rounded-lg border font-bold text-[10px] text-center ${isPaid ? "bg-violet-600 border-violet-600 text-white shadow-xs" : "bg-slate-50 border-slate-200 text-slate-600"}`}>Paid</button>
                <button type="button" onClick={() => setIsPaid(false)} className={`flex-1 py-1.5 rounded-lg border font-bold text-[10px] text-center ${!isPaid ? "bg-amber-600 border-amber-600 text-white shadow-xs" : "bg-slate-50 border-slate-200 text-slate-600"}`}>Credit</button>
              </div>
            </div>
          </div>

          {/* Items intake register */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                  <th className="py-2.5 px-4 w-1/3">Product</th>
                  <th className="py-2.5 text-right w-16">Qty *</th>
                  <th className="py-2.5 text-right w-20">Cost (₹)</th>
                  <th className="py-2.5 text-right w-12">GST%</th>
                  <th className="py-2.5 px-2 w-24">Batch No</th>
                  <th className="py-2.5 px-2 w-28">Expiry Date</th>
                  <th className="py-2.5 text-center w-12">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const qty = parseFloat(item.quantity as any) || 0;
                  const price = parseFloat(item.purchasePrice as any) || 0;
                  const lineTot = qty * price * (1 + item.gstRate / 100);

                  return (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-2 px-4">
                        <select value={item.productId || ""} onChange={e => handleItemProductChange(idx, e.target.value)} required className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none">
                          <option value="">Choose product...</option>
                          {activeProducts.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                        </select>
                      </td>
                      <td className="py-2">
                        <input type="number" required min="1" value={item.quantity} onChange={e => handleItemValueChange(idx, "quantity", e.target.value)} className="w-full text-right bg-slate-50 border border-slate-200 rounded px-2 py-1 font-bold focus:outline-none" />
                      </td>
                      <td className="py-2">
                        <input type="number" required min="0.1" step="0.01" value={item.purchasePrice} onChange={e => handleItemValueChange(idx, "purchasePrice", e.target.value)} className="w-full text-right bg-slate-50 border border-slate-200 rounded px-2 py-1 font-bold focus:outline-none" />
                      </td>
                      <td className="py-2 text-right font-mono text-slate-500 font-semibold px-2">{item.gstRate}%</td>
                      <td className="py-2 px-1">
                        <input type="text" placeholder="Batch No" value={item.batch} onChange={e => handleItemValueChange(idx, "batch", e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 font-mono focus:outline-none" />
                      </td>
                      <td className="py-2 px-1">
                        <input type="date" value={item.expiry} onChange={e => handleItemValueChange(idx, "expiry", e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded px-1 py-0.5 focus:outline-none" />
                      </td>
                      <td className="py-2 text-center">
                        <button type="button" onClick={() => handleRemoveItem(idx)} className="p-1 hover:bg-rose-50 rounded text-rose-500 hover:text-rose-600"><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="bg-slate-50/50 px-4 py-2 border-t border-slate-100">
              <button type="button" onClick={handleAddItem} className="text-emerald-700 font-bold hover:text-emerald-800 flex items-center gap-1"><Plus size={14} /> Add Product Row</button>
            </div>
          </div>

          {/* Pricing & Form Submit */}
          <div className="flex justify-between items-start pt-2">
            <p className="text-[10px] text-slate-400 font-bold uppercase mt-2">Inventory is updated immediately upon saving.</p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 w-72 space-y-1.5 font-bold text-slate-600">
              <div className="flex justify-between"><span>Subtotal:</span><span>{fmtINR(summary.subtotal)}</span></div>
              <div className="flex justify-between text-slate-500 font-medium"><span>Tax (CGST + SGST):</span><span>{fmtINR(summary.cgst + summary.sgst)}</span></div>
              <div className="h-px bg-slate-200 my-1" />
              <div className="flex justify-between font-black text-sm text-slate-950"><span>Grand Total:</span><span>{fmtINR(summary.total)}</span></div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button type="button" onClick={onClose} className="border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs py-2 px-4 rounded-xl">Cancel</button>
            <button type="submit" className="bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2 px-6 rounded-xl transition-all shadow-sm">Save Purchase Entry</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── New Goods Receipt Note (GRN) Modal ──────────────────────────────────────
function NewGRNModal({
  initialMode,
  suppliers,
  products,
  purchaseOrders,
  initialPO,
  initialGRN,
  onClose,
  onSave
}: {
  initialMode: "po" | "direct";
  suppliers: Supplier[];
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  initialPO?: PurchaseOrder | null;
  initialGRN?: GoodsReceiptNote | null;
  onClose: () => void;
  onSave: (grn: Omit<GoodsReceiptNote, "id" | "grnNumber"> & { id?: string; grnNumber?: string }, status: "Draft" | "Received") => void;
}) {
  const [mode, setMode] = useState<"po" | "direct">(initialGRN ? (initialGRN.poNumber === "Direct" ? "direct" : "po") : initialMode);
  const [selectedPOId, setSelectedPOId] = useState<string>(initialPO?.id || (initialGRN && initialGRN.poNumber !== "Direct" ? (purchaseOrders.find(p => p.poNumber === initialGRN.poNumber)?.id || "") : ""));
  const [supplierId, setSupplierId] = useState<string>(initialGRN ? String(initialGRN.supplierId) : "");
  const [warehouse, setWarehouse] = useState<string>(initialGRN ? initialGRN.warehouse : "Main Store");
  const [receiptDate, setReceiptDate] = useState<string>(initialGRN ? initialGRN.receiptDate : new Date().toISOString().split("T")[0]);

  const [items, setItems] = useState<{
    productId: any;
    productName: string;
    sku: string;
    orderedQty: number;
    previouslyReceivedQty: number;
    intakeQty?: number;
    receivedQty: number;
    batch: string;
    batchNo?: string;
    expiry: string;
    expiryDate?: string;
  }[]>([]);

  const activeSuppliers = useMemo(() => suppliers.filter(s => s.status === "Active"), [suppliers]);
  const activeProducts = useMemo(() => products.filter(p => p.status === "Active"), [products]);

  const eligiblePOs = useMemo(() => {
    return purchaseOrders.filter(p => p.status === "Approved" || p.status === "Ordered" || p.status === "Partially Received");
  }, [purchaseOrders]);

  useEffect(() => {
    if (initialGRN) {
      setItems(initialGRN.items.map(item => ({
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        orderedQty: item.orderedQty,
        previouslyReceivedQty: item.orderedQty - item.remainingQty - item.receivedQty,
        intakeQty: item.receivedQty,
        receivedQty: item.receivedQty,
        batch: item.batch,
        batchNo: item.batch,
        expiry: item.expiry,
        expiryDate: item.expiry
      })));
      return;
    }

    if (mode === "po") {
      const selectedPO = purchaseOrders.find(p => p.id === selectedPOId);
      if (selectedPO) {
        setSupplierId(String(selectedPO.supplierId));
        setWarehouse(selectedPO.warehouse);
        setItems(selectedPO.items.map(item => {
          const remaining = item.quantity - item.receivedQuantity;
          const initQty = remaining > 0 ? remaining : 0;
          return {
            productId: item.productId,
            productName: item.productName,
            sku: item.sku,
            orderedQty: item.quantity,
            previouslyReceivedQty: item.receivedQuantity,
            intakeQty: initQty,
            receivedQty: initQty,
            batch: `B-${Date.now().toString().slice(-4)}`,
            batchNo: `B-${Date.now().toString().slice(-4)}`,
            expiry: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0],
            expiryDate: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0]
          };
        }));
      } else {
        setItems([]);
      }
    } else {
      if (items.length === 0 || (typeof items[0].productId === "number" && items[0].productId !== 0)) {
        setItems([{
          productId: 0,
          productName: "",
          sku: "",
          orderedQty: 0,
          previouslyReceivedQty: 0,
          intakeQty: 1,
          receivedQty: 1,
          batch: `B-${Date.now().toString().slice(-4)}`,
          batchNo: `B-${Date.now().toString().slice(-4)}`,
          expiry: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0],
          expiryDate: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0]
        }]);
      }
    }
  }, [mode, selectedPOId, purchaseOrders, initialGRN]);

  const handlePOChange = (id: string) => {
    setSelectedPOId(id);
  };

  const handleQtyChange = (index: number, val: string) => {
    const qty = parseFloat(val) || 0;
    setItems(prev => prev.map((item, idx) => idx === index ? { ...item, intakeQty: qty, receivedQty: qty } : item));
  };

  const handleBatchChange = (index: number, val: string) => {
    setItems(prev => prev.map((item, idx) => idx === index ? { ...item, batch: val } : item));
  };

  const handleExpiryChange = (index: number, val: string) => {
    setItems(prev => prev.map((item, idx) => idx === index ? { ...item, expiry: val } : item));
  };

  const handleProductChange = (index: number, val: string) => {
    const prod = products.find(p => String(p.id) === String(val));
    if (!prod) return;
    setItems(prev => prev.map((item, idx) => idx === index ? {
      ...item,
      productId: val,
      productName: prod.name,
      sku: prod.sku,
      orderedQty: 0,
      previouslyReceivedQty: 0
    } : item));
  };

  const handleAddDirectRow = () => {
    setItems(prev => [...prev, {
      productId: "",
      productName: "",
      sku: "",
      orderedQty: 0,
      previouslyReceivedQty: 0,
      intakeQty: 1,
      receivedQty: 1,
      batch: `B-${Date.now().toString().slice(-4)}`,
      batchNo: `B-${Date.now().toString().slice(-4)}`,
      expiry: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0],
      expiryDate: new Date(Date.now() + 365*24*60*60*1000).toISOString().split("T")[0]
    }]);
  };

  const handleRemoveDirectRow = (index: number) => {
    if (items.length === 1) return;
    setItems(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleFormSubmit = (status: "Draft" | "Received") => {
    if (!supplierId || String(supplierId).trim() === "") {
      alert("Please select a Supplier.");
      return;
    }

    if (mode === "po" && !selectedPOId) {
      alert("Please select a Purchase Order.");
      return;
    }

    const preparedItems = items.map(item => {
      const intake = item.intakeQty !== undefined ? Number(item.intakeQty) : Number(item.receivedQty || 0);
      const rec = (item.receivedQty !== undefined && Number(item.receivedQty) > 0) ? Number(item.receivedQty) : intake;
      return {
        ...item,
        intakeQty: intake,
        receivedQty: rec,
        batchNo: item.batchNo || item.batch || "B-GEN",
        batch: item.batch || item.batchNo || "B-GEN",
        expiryDate: item.expiryDate || item.expiry || null,
        expiry: item.expiry || item.expiryDate || null,
      };
    });

    const validItems = preparedItems.filter(item => {
      const pValid = item.productId !== undefined && item.productId !== null && String(item.productId).trim() !== "" && String(item.productId) !== "0";
      return pValid && (item.receivedQty > 0 || item.intakeQty > 0);
    });

    if (validItems.length === 0) {
      alert("Please enter received quantity greater than 0 for at least one item.");
      return;
    }

    const selectedPO = purchaseOrders.find(p => String(p.id) === String(selectedPOId));
    const supp = suppliers.find(s => String(s.id) === String(supplierId));

    const grnItemsData = validItems.map(item => {
      const remaining = mode === "po" ? Math.max(0, item.orderedQty - item.previouslyReceivedQty - item.receivedQty) : 0;
      return {
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        orderedQty: item.orderedQty,
        receivedQty: item.receivedQty,
        intakeQty: item.intakeQty,
        remainingQty: remaining,
        batch: item.batch || "B-GEN",
        batchNo: item.batchNo || item.batch || "B-GEN",
        expiry: item.expiry || "N/A",
        expiryDate: item.expiryDate || item.expiry || null
      };
    });

    onSave({
      id: initialGRN?.id,
      grnNumber: initialGRN?.grnNumber,
      poNumber: mode === "po" ? (selectedPO?.poNumber || "") : "Direct",
      supplierId: String(supplierId),
      supplierName: supp?.name || "",
      warehouse,
      receiptDate,
      items: grnItemsData,
      status
    }, status);

    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl border border-slate-100 max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200 font-sans text-xs">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl flex-shrink-0">
          <div className="flex items-center gap-2">
            <PackageCheck size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900">
              {initialGRN ? `Process GRN — ${initialGRN.grnNumber}` : "New Goods Receipt Note (GRN)"}
            </h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1 text-slate-700">
          {!initialGRN && (
            <div className="flex gap-2 p-1 bg-slate-100 rounded-lg w-fit mb-2">
              <button type="button" onClick={() => setMode("po")}
                className={`px-3 py-1.5 rounded-md font-bold text-[10px] ${mode === "po" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"}`}>
                Receive Against PO
              </button>
              <button type="button" onClick={() => setMode("direct")}
                className={`px-3 py-1.5 rounded-md font-bold text-[10px] ${mode === "direct" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-700"}`}>
                Direct Goods Receipt
              </button>
            </div>
          )}

          <div className="grid grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 font-bold text-slate-600">
            {mode === "po" ? (
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Select Purchase Order *</label>
                <select value={selectedPOId} onChange={e => handlePOChange(e.target.value)} disabled={!!initialGRN}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none disabled:bg-slate-100">
                  <option value="">Select PO</option>
                  {eligiblePOs.map(po => (
                    <option key={po.id} value={po.id}>{po.poNumber} — {po.supplierName} ({po.status})</option>
                  ))}
                  {initialGRN && initialGRN.poNumber !== "Direct" && (
                    <option value={selectedPOId}>{initialGRN.poNumber}</option>
                  )}
                </select>
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Supplier *</label>
                <select value={supplierId} onChange={e => setSupplierId(e.target.value)} disabled={!!initialGRN}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none disabled:bg-slate-100">
                  <option value="">Select Supplier</option>
                  {activeSuppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Warehouse *</label>
              <select value={warehouse} onChange={e => setWarehouse(e.target.value)} disabled={mode === "po" || !!initialGRN}
                className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none disabled:bg-slate-100">
                <option>Main Store</option>
                <option>Warehouse A</option>
                <option>Warehouse B</option>
              </select>
            </div>

            <div className="space-y-1 col-span-2">
              <label className="text-[10px] font-extrabold uppercase text-slate-400">Receipt Date *</label>
              <input type="date" value={receiptDate} onChange={e => setReceiptDate(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none" />
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden mt-3">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                  <th className="py-2.5 px-4 w-1/3">Item Details</th>
                  {mode === "po" && <th className="py-2.5 text-right w-16">Ordered</th>}
                  {mode === "po" && <th className="py-2.5 text-right w-16">Recvd</th>}
                  <th className="py-2.5 text-right w-20 px-2">Intake Qty *</th>
                  <th className="py-2.5 px-2 w-28">Batch No</th>
                  <th className="py-2.5 px-2 w-32">Expiry Date</th>
                  {mode === "direct" && <th className="py-2.5 text-center w-12">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => {
                  const remaining = item.orderedQty - item.previouslyReceivedQty;
                  return (
                    <tr key={idx} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-4 font-bold text-slate-800">
                        {mode === "po" ? (
                          <>
                            {item.productName}
                            <span className="block text-[9px] font-semibold text-slate-400 font-mono mt-0.5">{item.sku}</span>
                          </>
                        ) : (
                          <select value={item.productId || ""} onChange={e => handleProductChange(idx, e.target.value)} disabled={!!initialGRN}
                            className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs font-semibold focus:outline-none disabled:bg-slate-100">
                            <option value="">Choose product...</option>
                            {activeProducts.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                          </select>
                        )}
                      </td>

                      {mode === "po" && <td className="py-2.5 text-right font-semibold text-slate-500">{item.orderedQty}</td>}
                      {mode === "po" && <td className="py-2.5 text-right font-bold text-emerald-600">{item.previouslyReceivedQty}</td>}

                      <td className="py-2.5 px-2">
                        <input type="number" required min="0" step="any" max={mode === "po" ? remaining : undefined}
                          value={item.intakeQty !== undefined ? item.intakeQty : item.receivedQty} onChange={e => handleQtyChange(idx, e.target.value)}
                          className="w-full text-right bg-white border border-slate-200 rounded px-2 py-1 font-extrabold focus:outline-none text-xs" />
                      </td>

                      <td className="py-2.5 px-1.5">
                        <input type="text" placeholder="Batch code"
                          value={item.batch} onChange={e => handleBatchChange(idx, e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded px-2 py-0.5 font-mono focus:outline-none text-[11px]" />
                      </td>

                      <td className="py-2.5 px-1.5">
                        <input type="date"
                          value={item.expiry} onChange={e => handleExpiryChange(idx, e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded px-2 py-0.5 focus:outline-none text-[11px]" />
                      </td>

                      {mode === "direct" && (
                        <td className="py-2.5 text-center">
                          <button type="button" onClick={() => handleRemoveDirectRow(idx)} disabled={!!initialGRN}
                            className="p-1 hover:bg-rose-50 rounded text-rose-500 hover:text-rose-600 disabled:opacity-50">
                            <Trash2 size={13} />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {mode === "direct" && !initialGRN && (
              <div className="bg-slate-50/50 px-4 py-2 border-t border-slate-100">
                <button type="button" onClick={handleAddDirectRow}
                  className="text-emerald-700 font-bold hover:text-emerald-800 flex items-center gap-1"><Plus size={14} /> Add Product Row</button>
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl flex justify-between flex-shrink-0">
          <button type="button" onClick={onClose}
            className="border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs py-2 px-4 rounded-xl">Cancel</button>
          <div className="flex gap-2">
            {(!initialGRN || initialGRN.status === "Draft") && (
              <button type="button" onClick={() => handleFormSubmit("Draft")}
                className="border border-slate-900 text-slate-900 font-bold text-xs py-2 px-4 rounded-xl hover:bg-slate-50">Save as Draft</button>
            )}
            <button type="button" onClick={() => handleFormSubmit("Received")}
              className="bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2 px-6 rounded-xl transition-all shadow-sm">Receive Goods</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── View Goods Receipt Note (GRN) Details Modal ────────────────────────────
function ViewGRNModal({ grn, onClose }: { grn: GoodsReceiptNote; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-100 flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200 font-sans text-xs">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-slate-700" />
            <h3 className="font-extrabold text-sm text-slate-900 font-sans">Goods Receipt Note Details — {grn.grnNumber}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4 text-slate-700">
          <div className="grid grid-cols-4 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-600">
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Supplier</p><p className="text-slate-950 mt-0.5">{grn.supplierName}</p></div>
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Warehouse</p><p className="text-slate-950 mt-0.5">{grn.warehouse}</p></div>
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Receipt Date</p><p className="text-slate-950 mt-0.5">{grn.receiptDate}</p></div>
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">PO Reference</p><p className="text-slate-950 mt-0.5">{grn.poNumber}</p></div>
          </div>

          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Received Items List</p>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                  <th className="py-2.5 px-4 w-1/3">Item Details</th>
                  {grn.poNumber !== "Direct" && <th className="py-2.5 text-right w-20">Ordered Qty</th>}
                  <th className="py-2.5 text-right w-20 px-2">Received Qty</th>
                  <th className="py-2.5 px-3 w-28">Batch No</th>
                  <th className="py-2.5 px-3 w-32">Expiry Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grn.items?.map(item => (
                  <tr key={item.productId} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-bold text-slate-800">
                      {item.productName}
                      <span className="block text-[9px] font-semibold text-slate-400 font-mono mt-0.5">{item.sku}</span>
                    </td>
                    {grn.poNumber !== "Direct" && <td className="py-3 text-right font-semibold text-slate-500">{item.orderedQty}</td>}
                    <td className="py-3 text-right font-extrabold text-emerald-700 px-2">{item.receivedQty}</td>
                    <td className="py-3 px-3 font-mono text-slate-600">{item.batch}</td>
                    <td className="py-3 px-3 text-slate-500 font-semibold">{item.expiry}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl flex items-center justify-between flex-shrink-0">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            grn.status === "Invoiced" ? "bg-purple-50 border-purple-200 text-purple-700" :
            grn.status === "Received" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-amber-50 border-amber-200 text-amber-700"
          }`}>{grn.status}</span>
          <div className="flex items-center gap-2">
            <a href={`/purchases/grn/${grn.id}`} className="bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2 px-4 rounded-xl flex items-center gap-1.5">
              <FileText size={14} /> Open GRN & Create Invoice
            </a>
            <button onClick={onClose} className="bg-slate-900 text-white font-bold text-xs py-2 px-4 rounded-xl">Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Purchase Order Details Modal (with workflow timelines and approvals) ──
function PODetailsModal({
  po,
  userRole,
  onClose,
  onSubmitForApproval,
  onApprove,
  onReject,
  onRequestChanges,
  onIssue
}: {
  po: PurchaseOrder;
  userRole: "Admin" | "Manager" | "PurchaseExecutive" | "StoreStaff";
  onClose: () => void;
  onSubmitForApproval: (poId: string) => void;
  onApprove: (poId: string, comments: string) => void;
  onReject: (poId: string, comments: string) => void;
  onRequestChanges: (poId: string, comments: string) => void;
  onIssue: (poId: string) => void;
}) {
  const [comments, setComments] = useState("");

  const showSubmit = (po.status === "Draft" || po.status === "Rejected") && (userRole === "PurchaseExecutive" || userRole === "Admin");
  const showReview = po.status === "Pending Approval" && (userRole === "Manager" || userRole === "Admin");
  const showIssue = po.status === "Approved" && (userRole === "PurchaseExecutive" || userRole === "Admin");

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm font-sans">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border border-slate-100 flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200 text-xs">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <FileText size={18} className="text-slate-700" />
            <h3 className="font-extrabold text-sm text-slate-900">Purchase Order Details — {po.poNumber}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          <div className="grid grid-cols-4 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-600">
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Supplier</p><p className="text-slate-950 mt-0.5">{po.supplierName}</p></div>
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Warehouse</p><p className="text-slate-950 mt-0.5">{po.warehouse}</p></div>
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Order Date</p><p className="text-slate-950 mt-0.5">{po.orderDate}</p></div>
            <div><p className="text-[10px] text-slate-400 font-extrabold uppercase">Expected Delivery</p><p className="text-slate-950 mt-0.5">{po.expectedDeliveryDate}</p></div>
          </div>

          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Purchase Items Grid</p>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400">
                  <th className="py-2.5 px-4 w-1/3">Item Details</th>
                  <th className="py-2.5 text-right w-20">Ordered</th>
                  <th className="py-2.5 text-right w-20">Received</th>
                  <th className="py-2.5 text-right w-24">Cost (₹)</th>
                  <th className="py-2.5 text-right w-16">GST%</th>
                  <th className="py-2.5 text-right w-24 px-4">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {po.items?.map(item => (
                  <tr key={item.productId} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-bold text-slate-800">
                      {item.productName}
                      <span className="block text-[9px] font-semibold text-slate-400 font-mono mt-0.5">{item.sku}</span>
                    </td>
                    <td className="py-3 text-right font-semibold text-slate-600">{item.quantity}</td>
                    <td className="py-3 text-right font-bold text-emerald-700">{item.receivedQuantity}</td>
                    <td className="py-3 text-right font-mono text-slate-500 font-semibold">{fmtINR(item.purchasePrice)}</td>
                    <td className="py-3 text-right font-semibold text-slate-500">{item.gstRate}%</td>
                    <td className="py-3 text-right font-extrabold text-slate-900 px-4">{fmtINR(item.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 space-y-3 mt-3">
            <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
              <ListTodo size={13} className="text-slate-500" />
              PO Lifecycle & Approval History
            </h4>
            <div className="space-y-3 font-sans">
              {po.approvalHistory?.map((entry, idx) => (
                <div key={idx} className="flex gap-3 text-[11px] items-start border-l border-slate-200 pl-3 ml-1 relative">
                  <div className="absolute -left-[4.5px] top-1 w-2 h-2 rounded-full bg-slate-400 border-2 border-white" />
                  <div className="flex-1">
                    <div className="flex justify-between items-center font-bold">
                      <span className="text-slate-800">{entry.action}</span>
                      <span className="text-[9px] text-slate-400 font-semibold">{entry.date}</span>
                    </div>
                    <p className="text-slate-500 text-[10px] mt-0.5">By <span className="font-bold text-slate-600">{entry.user}</span></p>
                    {entry.comments && <p className="text-slate-600 italic mt-1 bg-white border border-slate-100 rounded p-1.5 font-medium">"{entry.comments}"</p>}
                  </div>
                </div>
              ))}
              {(!po.approvalHistory || po.approvalHistory.length === 0) && (
                <p className="text-slate-400 text-center italic py-1.5">No approval history logged.</p>
              )}
            </div>
          </div>

          {showReview && (
            <div className="border-t border-slate-200 pt-4 space-y-2.5 mt-3 text-slate-700">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Review & Approval Actions</h4>
              <textarea value={comments} onChange={e => setComments(e.target.value)}
                placeholder="Enter review comments or remarks here..."
                rows={2}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-slate-400" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => {
                  onRequestChanges(po.id, comments);
                  setComments("");
                }} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold hover:bg-slate-50 text-slate-700 bg-white">Request Changes</button>
                <button type="button" onClick={() => {
                  onReject(po.id, comments);
                  setComments("");
                }} className="px-3 py-2 rounded-xl border border-rose-200 text-xs font-bold hover:bg-rose-50 text-rose-700 bg-white">Reject PO</button>
                <button type="button" onClick={() => {
                  onApprove(po.id, comments);
                  setComments("");
                }} className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold transition-all">Approve PO</button>
              </div>
            </div>
          )}

          {showSubmit && (
            <div className="border-t border-slate-200 pt-4 flex justify-between items-center mt-3">
              <div>
                <p className="font-bold text-slate-900">Ready for Review?</p>
                <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Submit draft for manager approval.</p>
              </div>
              <button type="button" onClick={() => onSubmitForApproval(po.id)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-all">Submit for Approval</button>
            </div>
          )}

          {showIssue && (
            <div className="border-t border-slate-200 pt-4 flex justify-between items-center mt-3">
              <div>
                <p className="font-bold text-slate-900">Issue Purchase Order</p>
                <p className="text-[10px] text-slate-400 font-semibold mt-0.5">Approved PO can now be formally issued to the supplier.</p>
              </div>
              <button type="button" onClick={() => onIssue(po.id)}
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 transition-all">Issue PO (Order)</button>
            </div>
          )}

          <div className="flex justify-between items-start pt-4 border-t border-slate-100 mt-4">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
              po.status === "Completed" ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
              po.status === "Ordered" ? "bg-blue-50 border-blue-200 text-blue-700" :
              po.status === "Partially Received" ? "bg-amber-50 border-amber-200 text-amber-700" :
              po.status === "Pending Approval" ? "bg-amber-50 border-amber-100 text-amber-600" :
              po.status === "Approved" ? "bg-emerald-50 border-emerald-100 text-emerald-600" :
              po.status === "Rejected" ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-slate-50 text-slate-500"
            }`}>{po.status}</span>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 w-72 space-y-1.5 font-bold text-slate-600">
              <div className="flex justify-between"><span>Subtotal:</span><span>{fmtINR(po.subtotal || 0)}</span></div>
              <div className="flex justify-between text-slate-500 font-medium"><span>Tax (CGST + SGST):</span><span>{fmtINR((po.cgst || 0) + (po.sgst || 0))}</span></div>
              <div className="h-px bg-slate-200 my-1" />
              <div className="flex justify-between font-black text-sm text-slate-950"><span>Grand Total:</span><span>{fmtINR(po.total || 0)}</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Supplier Profile Sliding Drawer ────────────────────────────────────────
function SupplierProfile({ supplier, profileDetails, onClose, onAddPayment }: {
  supplier: Supplier;
  profileDetails: any;
  onClose: () => void;
  onAddPayment: () => void;
}) {
  const [tab, setTab] = useState<"purchase-history" | "payments" | "ledger" | "open-pos">("ledger");

  const suppLedger = useMemo(() => profileDetails?.ledger || [], [profileDetails]);
  const purchaseHistory = useMemo(() => profileDetails?.purchaseHistory || [], [profileDetails]);
  const suppPayments = useMemo(() => profileDetails?.paymentHistory || [], [profileDetails]);
  const openPOs = useMemo(() => profileDetails?.openPOs || [], [profileDetails]);

  const totalPurchases = profileDetails?.totalPurchases || 0;
  const totalPayments = profileDetails?.totalPayments || 0;
  const outstandingPayable = profileDetails?.outstandingPayable !== undefined ? profileDetails.outstandingPayable : (supplier.outstandingPayable || 0);
  const lastPurchaseDate = profileDetails?.lastPurchaseDate || supplier.lastPurchaseDate || "—";

  // ── Print Ledger Statement ────────────────────────────────────────────────
  const handlePrintLedger = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return;

    const ledgerRows = suppLedger.map((l: any) => `
      <tr>
        <td style="padding: 8px; border-bottom: 1px solid #ddd; font-family: monospace;">${l.date || '—'}</td>
        <td style="padding: 8px; border-bottom: 1px solid #ddd; font-family: monospace;">${l.referenceNo || l.referenceNumber || '—'}</td>
        <td style="padding: 8px; border-bottom: 1px solid #ddd;">${l.description || '—'}</td>
        <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right; color: ${(l.debit || 0) > 0 ? '#10b981' : '#000'}">${(l.debit || 0) > 0 ? fmtINR(l.debit) : '—'}</td>
        <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right; color: ${(l.credit || 0) > 0 ? '#e11d48' : '#000'}">${(l.credit || 0) > 0 ? fmtINR(l.credit) : '—'}</td>
        <td style="padding: 8px; border-bottom: 1px solid #ddd; text-align: right; font-weight: bold;">${fmtINR(l.balance || l.runningBalance || 0)}</td>
      </tr>
    `).join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Supplier Ledger Statement - ${supplier.name || "Supplier"}</title>
          <style>
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 40px; color: #333; }
            .header { display: flex; justify-content: space-between; margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 20px; }
            .store-title { font-size: 24px; font-weight: 800; color: #10b981; }
            .title { font-size: 20px; font-weight: 700; text-transform: uppercase; margin-top: 10px; }
            .info-grid { display: grid; grid-template-cols: 1fr 1fr; gap: 20px; margin-bottom: 30px; }
            .info-block p { margin: 4px 0; font-size: 13px; }
            .summary-table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
            .summary-table th, .summary-table td { padding: 12px; border: 1px solid #e2e8f0; text-align: center; }
            .summary-table th { background: #f8fafc; font-size: 11px; text-transform: uppercase; }
            .summary-table td { font-weight: bold; font-size: 15px; }
            table.ledger { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
            table.ledger th { background-color: #f1f5f9; padding: 10px; text-align: left; border-bottom: 2px solid #cbd5e1; text-transform: uppercase; font-size: 10px; color: #475569; }
            table.ledger th.right, table.ledger td.right { text-align: right; }
            .footer { margin-top: 50px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; padding-top: 15px; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="store-title">BillMaster Enterprise</div>
              <div class="title">Supplier Account Ledger Statement</div>
            </div>
            <div style="text-align: right; font-size: 12px; color: #64748b;">
              <p>Statement Date: ${new Date().toLocaleDateString()}</p>
            </div>
          </div>
          
          <div class="info-grid">
            <div class="info-block">
              <h4 style="margin: 0 0 8px 0; font-size: 12px; text-transform: uppercase; color: #64748b;">Supplier Information</h4>
              <p><strong>Name:</strong> ${supplier.name || "N/A"}</p>
              <p><strong>Contact Person:</strong> ${supplier.contactPerson || "N/A"}</p>
              <p><strong>Email:</strong> ${supplier.email || "N/A"}</p>
              <p><strong>Mobile:</strong> ${supplier.phone || "N/A"}</p>
              <p><strong>Address:</strong> ${supplier.address || 'N/A'}</p>
              <p><strong>GSTIN:</strong> ${supplier.gstNumber || 'N/A'}</p>
            </div>
            <div class="info-block" style="text-align: right;">
              <h4 style="margin: 0 0 8px 0; font-size: 12px; text-transform: uppercase; color: #64748b;">Account Status</h4>
              <p><strong>Supplier Type:</strong> ${supplier.supplierType || "N/A"}</p>
              <p><strong>Joined Date:</strong> ${supplier.joinedDate || "N/A"}</p>
            </div>
          </div>

          <table class="summary-table">
            <thead>
              <tr>
                <th>Total Purchase Value</th>
                <th>Total Repayments</th>
                <th>Outstanding Payable</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="color: #0f172a;">${fmtINR(totalPurchases)}</td>
                <td style="color: #10b981;">${fmtINR(totalPayments)}</td>
                <td style="color: #ef4444;">${fmtINR(outstandingPayable)}</td>
              </tr>
            </tbody>
          </table>

          <h3 style="font-size: 14px; margin-top: 40px; border-bottom: 1px solid #cbd5e1; padding-bottom: 5px;">Detailed Transaction Ledger</h3>
          <table class="ledger">
            <thead>
              <tr>
                <th>Date</th>
                <th>Purchase/Ref Number</th>
                <th>Description</th>
                <th class="right">Debit (We Pay)</th>
                <th class="right">Credit (We Buy)</th>
                <th class="right">Running Balance</th>
              </tr>
            </thead>
            <tbody>
              ${ledgerRows}
            </tbody>
          </table>

          <div class="footer">
            <p>Thank you for your business! For any discrepancies, please contact finance department.</p>
            <p>Generated automatically via BillMaster ERP Suite.</p>
          </div>
          
          <script>
            window.onload = function() {
              window.print();
            }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // ── Export Excel (CSV) ────────────────────────────────────────────────────
  const handleExportCSV = () => {
    const headers = ["Date", "Purchase Number", "Description", "Debit", "Credit", "Balance"];
    const rows = suppLedger.map((l: any) => [
      l.date || '—',
      l.referenceNo || l.referenceNumber || '—',
      l.description || '—',
      l.debit || 0,
      l.credit || 0,
      l.balance || l.runningBalance || 0
    ]);

    const csvContent = [headers, ...rows].map(e => e.join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${(supplier.name || "supplier").replace(/\s+/g, "_")}_ledger.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex justify-end z-50 backdrop-blur-xs transition-opacity duration-300">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-white h-screen shadow-2xl border-l border-slate-200 flex flex-col z-10 animate-in slide-in-from-right duration-300 font-sans">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center text-white font-black text-base">
              {supplier.name?.charAt(0) || "?"}
            </div>
            <div>
              <h3 className="font-extrabold text-slate-900 text-sm leading-snug">{supplier.name}</h3>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${supplier.status === "Active" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{supplier.status}</span>
                <span className="text-[10px] text-slate-400 font-semibold">{supplier.phone}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={onAddPayment} className="h-8 px-3 rounded-lg bg-violet-600 text-white text-xs font-bold flex items-center gap-1.5 hover:bg-violet-700 transition-colors shadow-sm">
              <Plus size={13} /> Record Payment
            </button>
            <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400"><X size={15} /></button>
          </div>
        </div>

        {/* Info Grid (Supplier Info & summaries) */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 gap-4">
            
            {/* Supplier Details Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Supplier Details</h4>
              <div className="space-y-1.5 text-xs text-slate-700">
                <p className="flex items-center gap-2 font-semibold">
                  <span className="w-4 text-slate-400">👤</span> {supplier.name}
                </p>
                <p className="flex items-center gap-2 font-mono text-[11px]">
                  <span className="w-4 text-slate-400">📞</span> {supplier.phone}
                </p>
                <p className="flex items-center gap-2">
                  <span className="w-4 text-slate-400">📍</span> {supplier.address || "No Address Provided"}
                </p>
                <p className="flex items-center gap-2 text-emerald-700 font-bold">
                  <span className="w-4 text-slate-400">📄</span> GSTIN: {supplier.gstNumber || "N/A"}
                </p>
              </div>
            </div>

            {/* Financial Overview Card */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Financial Summary</h4>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Supplier Type:</span>
                  <span className="font-bold text-slate-800">{supplier.supplierType || "Wholesaler"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Purchased:</span>
                  <span className="font-extrabold text-slate-900">{fmtINR(totalPurchases)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Total Payments:</span>
                  <span className="font-extrabold text-emerald-700">{fmtINR(totalPayments)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Outstanding Payable:</span>
                  <span className={`font-extrabold ${outstandingPayable > 0 ? "text-rose-600 animate-pulse" : "text-emerald-700"}`}>
                    {fmtINR(outstandingPayable)}
                  </span>
                </div>
                <div className="h-px bg-slate-200 my-1" />
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>Last Purchase Date:</span>
                  <span>{lastPurchaseDate}</span>
                </div>
              </div>
            </div>

          </div>

          {/* Navigation Tabs */}
          <div className="flex border-b border-slate-200 bg-white">
            {([
              { id: "purchase-history", label: "Purchase History", count: purchaseHistory.length },
              { id: "payments", label: "Payment History", count: suppPayments.length },
              { id: "ledger", label: "Supplier Ledger", count: suppLedger.length },
              { id: "open-pos", label: "Open POs", count: openPOs.length },
            ] as const).map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex-1 text-center py-2.5 border-b-2 text-xs font-bold transition-all ${tab === t.id ? "border-slate-900 text-slate-900" : "border-transparent text-slate-400 hover:text-slate-600"}`}
              >
                {t.label}
                <span className="ml-1 text-[9px] opacity-75 font-normal">({t.count})</span>
              </button>
            ))}
          </div>

          {/* Tab Contents */}
          <div className="min-h-56 bg-white border border-slate-100 rounded-xl overflow-hidden shadow-xs">
            
            {/* PURCHASE HISTORY TAB */}
            {tab === "purchase-history" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2 px-3 text-left">Invoice Number</th>
                      <th className="py-2 text-left">Supplier Ref #</th>
                      <th className="py-2 text-left">Date</th>
                      <th className="py-2 text-right">Total Amount</th>
                      <th className="py-2 text-right">Outstanding</th>
                      <th className="py-2 text-center px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {purchaseHistory.length === 0 && (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-medium">No purchase history found.</td></tr>
                    )}
                    {purchaseHistory.map((inv: any) => (
                      <tr key={inv.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2 px-3 font-mono text-slate-900 font-bold">{inv.invoiceNumber}</td>
                        <td className="py-2 font-mono text-slate-600">{inv.supplierInvoiceNumber || "—"}</td>
                        <td className="py-2 text-slate-500">{inv.invoiceDate}</td>
                        <td className="py-2 text-right font-bold text-slate-900">{fmtINR(inv.grandTotal)}</td>
                        <td className="py-2 text-right font-bold text-amber-700">{fmtINR(inv.outstandingAmount)}</td>
                        <td className="py-2 text-center px-3">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            inv.status === "Paid" ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
                            inv.status === "Partially Paid" ? "bg-blue-50 border-blue-200 text-blue-700" :
                            inv.status === "Posted" ? "bg-purple-50 border-purple-200 text-purple-700" : "bg-slate-50 text-slate-500"
                          }`}>{inv.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* PAYMENT HISTORY TAB */}
            {tab === "payments" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2 px-3 text-left">Payment No</th>
                      <th className="py-2 text-left">Date</th>
                      <th className="py-2 text-left">Method</th>
                      <th className="py-2 text-left">Reference Number</th>
                      <th className="py-2 text-right px-3">Amount</th>
                      <th className="py-2 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {suppPayments.length === 0 && (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-medium">No payment history found.</td></tr>
                    )}
                    {suppPayments.map((p: any) => (
                      <tr key={p.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2 px-3 font-mono text-slate-900 font-bold">{p.paymentNumber || p.id}</td>
                        <td className="py-2 font-mono text-slate-500">{p.date}</td>
                        <td className="py-2 text-slate-700">{p.method}</td>
                        <td className="py-2 font-mono text-slate-500">{p.reference || p.referenceNumber || "—"}</td>
                        <td className="py-2 text-right px-3 font-extrabold text-emerald-700">{fmtINR(p.amount)}</td>
                        <td className="py-2 text-center font-bold text-emerald-600 text-[10px]">{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* SUPPLIER LEDGER TAB */}
            {tab === "ledger" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2 px-3 text-left">Date</th>
                      <th className="py-2 text-left">Reference Number</th>
                      <th className="py-2 text-left">Description</th>
                      <th className="py-2 text-right">Debit</th>
                      <th className="py-2 text-right">Credit</th>
                      <th className="py-2 text-right px-3">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {suppLedger.length === 0 && (
                      <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-medium">No ledger transactions found.</td></tr>
                    )}
                    {suppLedger.map((l: any) => (
                      <tr key={l.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2 px-3 font-mono text-slate-500">{l.date || "—"}</td>
                        <td className="py-2 font-mono text-slate-600">{l.referenceNo || l.referenceNumber || "—"}</td>
                        <td className="py-2 text-slate-800">{l.description || "—"}</td>
                        <td className="py-2 text-right text-emerald-600">{(l.debit || 0) > 0 ? fmtINR(l.debit) : "—"}</td>
                        <td className="py-2 text-right text-rose-600">{(l.credit || 0) > 0 ? fmtINR(l.credit) : "—"}</td>
                        <td className="py-2 text-right px-3 font-bold text-slate-900">{fmtINR(l.balance !== undefined ? l.balance : l.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* OPEN POS TAB */}
            {tab === "open-pos" && (
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider">
                      <th className="py-2 px-3 text-left">PO Number</th>
                      <th className="py-2 text-left">Date</th>
                      <th className="py-2 text-left">Warehouse</th>
                      <th className="py-2 text-right">Total Amount</th>
                      <th className="py-2 text-center px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-semibold text-slate-700">
                    {openPOs.length === 0 && (
                      <tr><td colSpan={5} className="py-8 text-center text-slate-400 font-medium">No open purchase orders found.</td></tr>
                    )}
                    {openPOs.map((po: any) => (
                      <tr key={po.id} className="hover:bg-slate-50/50 font-sans">
                        <td className="py-2 px-3 font-mono text-slate-900 font-bold">{po.poNumber}</td>
                        <td className="py-2 text-slate-500">{po.orderDate}</td>
                        <td className="py-2 text-slate-500">{po.warehouse}</td>
                        <td className="py-2 text-right font-bold text-slate-900">{fmtINR(po.total)}</td>
                        <td className="py-2 text-center px-3 font-sans">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            po.status === "Pending Approval" ? "bg-amber-50 border-amber-200 text-amber-700" :
                            po.status === "Approved" ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
                            po.status === "Ordered" ? "bg-blue-50 border-blue-200 text-blue-700" :
                            po.status === "Partially Received" ? "bg-amber-50 border-amber-200 text-amber-700" : "bg-slate-50 text-slate-500"
                          }`}>{po.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          </div>
        </div>

        {/* Footer actions for Ledger View */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2 flex-shrink-0">
          <button onClick={handlePrintLedger} className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 bg-white shadow-xs">
            <Printer size={13} className="text-slate-400" /> Print Ledger
          </button>
          <button onClick={handlePrintLedger} className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 bg-white shadow-xs">
            <Download size={13} className="text-blue-500" /> Export PDF
          </button>
          <button onClick={handleExportCSV} className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 flex items-center gap-1.5 bg-white shadow-xs">
            <Download size={13} className="text-emerald-600" /> Export Excel
          </button>
        </div>

      </div>
    </div>
  );
}

// ─── Import Suppliers Modal ────────────────────────────────────────────────
function ImportModal({ onClose, onImport }: { onClose: () => void; onImport: (csvText: string) => void }) {
  const [text, setText] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onImport(text);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 animate-in zoom-in-95 duration-200 font-sans">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <Upload size={18} className="text-emerald-600" />
            <h3 className="font-extrabold text-sm text-slate-900">Import Suppliers</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400"><X size={15} /></button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="space-y-1">
            <label className="text-[10px] font-extrabold uppercase text-slate-400">CSV Formatted Data *</label>
            <p className="text-[10px] text-slate-400 font-semibold mb-2">Paste supplier rows below. Format: <br /><b>Name, Phone, [GST Number], [Address], [Type (Manufacturer/Distributor/Wholesaler)]</b></p>
            <textarea required rows={8} value={text} onChange={e => setText(e.target.value)}
              placeholder="Gada Electronics, 9922887711, 24AAAAG1234F1Z9, Mumbai, Wholesaler&#10;Supreme Pipes, 9876543222, 27BBBBG5678D1Z2, Pune, Manufacturer"
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-violet-500" />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl">Cancel</button>
            <button type="submit" className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl shadow-xs">Import List</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Main Supplier Management Page ──────────────────────────────────────────
export default function SuppliersPage() {
  return (
    <PermissionGuard permission="suppliers.view">
      <SuppliersPageContent />
    </PermissionGuard>
  );
}

function SuppliersPageContent() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [supplierLedger, setSupplierLedger] = useState<SupplierLedgerEntry[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  // Search & Filter State
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [payableFilter, setPayableFilter] = useState(false);
  const [activeTab, setActiveTab] = useState<"suppliers" | "purchaseOrders" | "grn" | "analytics">("suppliers");

  // User Role State
  const [userRole, setUserRole] = useState<"Admin" | "Manager" | "PurchaseExecutive" | "StoreStaff">("Admin");
  const { user: currentUser } = useCurrentUser();
  const [mounted, setMounted] = useState(false);

  // GRN and Audit Log States
  const [grns, setGrns] = useState<GoodsReceiptNote[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [showNewGRNModal, setShowNewGRNModal] = useState<"po" | "direct" | null>(null);
  const [viewingGRN, setViewingGRN] = useState<GoodsReceiptNote | null>(null);
  const [editingGRN, setEditingGRN] = useState<GoodsReceiptNote | null>(null);

  // PO Tab Filters
  const [poSearch, setPoSearch] = useState("");
  const [poStatusFilter, setPoStatusFilter] = useState("All");
  const [poWarehouseFilter, setPoWarehouseFilter] = useState("All");

  // Modals / Drawer toggles
  const [formSupplier, setFormSupplier] = useState<Supplier | null | "new">(null);
  const [paymentSupplier, setPaymentSupplier] = useState<Supplier | null>(null);
  const [profileSupplier, setProfileSupplier] = useState<Supplier | null>(null);
  const [showPOModal, setShowPOModal] = useState(false);
  const [showDirectPurchaseModal, setShowDirectPurchaseModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [grnPO, setGrnPO] = useState<PurchaseOrder | null>(null);
  const [viewingPO, setViewingPO] = useState<PurchaseOrder | null>(null);

  const fetchPOs = async () => {
    try {
      const res = await fetch("/api/purchases");
      if (res.ok) {
        const data = await res.json();
        setPurchaseOrders(data);
      }
    } catch (err) {
      console.error("Failed to fetch POs:", err);
    }
  };

  const fetchGRNs = async () => {
    try {
      const res = await fetch("/api/grns");
      if (res.ok) {
        const json = await res.json();
        const rawList: any[] = Array.isArray(json) ? json : (json.data || []);
        const mapped: GoodsReceiptNote[] = rawList.map((g: any) => ({
          id: g.id,
          grnNumber: g.grnNumber,
          poNumber: g.purchaseOrder?.poNumber || "Direct",
          supplierId: g.supplierId,
          supplierName: g.supplier?.name || "",
          warehouse: g.warehouse?.name || "",
          receiptDate: g.receiptDate ? new Date(g.receiptDate).toISOString().split("T")[0] : "",
          status: g.status,
          items: (g.items || []).map((it: any) => ({
            productId: it.productId,
            productName: it.product?.name || "",
            sku: it.product?.sku || "",
            orderedQty: it.orderedQty ?? 0,
            receivedQty: it.receivedQty ?? 0,
            remainingQty: it.remainingQty ?? 0,
            batch: it.batchNumber || it.batch || "",
            expiry: it.expiryDate ? new Date(it.expiryDate).toISOString().split("T")[0] : "",
          })),
        }));
        setGrns(mapped);
      }
    } catch (err) {
      console.error("Failed to fetch GRNs:", err);
    }
  };

  const fetchPayments = async () => {
    try {
      const res = await fetch("/api/payments");
      if (res.ok) {
        const data = await res.json();
        setSupplierPayments(data.filter((p: any) => p.direction === "Outward"));
      }
    } catch (err) {
      console.error("Failed to fetch payments:", err);
    }
  };

  const fetchMovements = async () => {
    try {
      const res = await fetch("/api/inventory/transactions");
      if (res.ok) {
        const data = await res.json();
        setMovements(data);
      }
    } catch (err) {
      console.error("Failed to fetch movements:", err);
    }
  };

  const fetchAuditLogsList = async () => {
    try {
      const res = await fetch("/api/audit-logs");
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data);
      }
    } catch (err) {
      console.error("Failed to fetch audit logs:", err);
    }
  };

  const [warehouses, setWarehouses] = useState<any[]>([]);

  const fetchWarehousesList = async () => {
    try {
      const res = await fetch("/api/warehouses");
      if (res.ok) {
        const data = await res.json();
        setWarehouses(Array.isArray(data) ? data : data.data || []);
      }
    } catch (err) {
      console.error("Failed to fetch warehouses:", err);
    }
  };

  const fetchProductsList = async () => {
    try {
      const res = await fetch("/api/products");
      if (res.ok) {
        const data = await res.json();
        setProducts(data);
      }
    } catch (err) {
      console.error("Failed to fetch products:", err);
    }
  };

  // State to hold dynamic profile details
  const [profileDetails, setProfileDetails] = useState<any>(null);

  useEffect(() => {
    if (profileSupplier) {
      const loadDetails = async () => {
        try {
          const res = await fetch(`/api/suppliers/${profileSupplier.id}`);
          if (res.ok) {
            const data = await res.json();
            setProfileDetails(data);
          }
        } catch (err) {
          console.error("Failed to load supplier details:", err);
        }
      };
      loadDetails();
    } else {
      setProfileDetails(null);
    }
  }, [profileSupplier]);

  useEffect(() => {
    setMounted(true);
    fetchSuppliers();
    fetchPOs();
    fetchGRNs();
    fetchPayments();
    fetchMovements();
    fetchAuditLogsList();
    fetchProductsList();
    fetchWarehousesList();
  }, []);

  const logAction = (action: string, details: string) => {};

  // Summary Metrics
  const stats = useMemo(() => {
    const total = suppliers.length;
    const active = suppliers.filter(s => s.status === "Active").length;
    
    // Total Purchase values sums all non-draft non-cancelled PO totals
    const totalPurchaseValue = purchaseOrders
      .filter(p => p.status !== "Draft" && p.status !== "Cancelled")
      .reduce((sum, p) => sum + (p.total || 0), 0);

    const pendingPOs = purchaseOrders.filter(p => p.status === "Ordered" || p.status === "Partially Received").length;
    const awaitingReceipt = purchaseOrders.filter(p => p.status === "Ordered").length;
    const outstandingDues = suppliers.reduce((sum, s) => sum + (s.outstandingPayable || 0), 0);

    return { total, active, totalPurchaseValue, pendingPOs, awaitingReceipt, outstandingDues };
  }, [suppliers, purchaseOrders]);

  // Suppliers filtering
  const filteredSuppliers = useMemo(() => {
    return suppliers.filter(s => {
      const matchSearch = s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.phone.includes(search) || (s.gstNumber || "").toLowerCase().includes(search.toLowerCase());
      const matchStatus = statusFilter === "All" || s.status === statusFilter;
      const matchPayable = !payableFilter || (s.outstandingPayable || 0) > 0;
      return matchSearch && matchStatus && matchPayable;
    });
  }, [suppliers, search, statusFilter, payableFilter]);

  // POs filtering
  const filteredPOs = useMemo(() => {
    return purchaseOrders.filter(po => {
      const matchSearch = (po.poNumber || "").toLowerCase().includes(poSearch.toLowerCase()) ||
        (po.supplierName || "").toLowerCase().includes(poSearch.toLowerCase());
      const matchStatus = poStatusFilter === "All" || po.status === poStatusFilter;
      const matchWH = poWarehouseFilter === "All" || po.warehouse === poWarehouseFilter;
      return matchSearch && matchStatus && matchWH;
    });
  }, [purchaseOrders, poSearch, poStatusFilter, poWarehouseFilter]);

  // Analytics computation
  const analytics = useMemo(() => {
    // Current month/year filter
    const now = new Date();
    const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    
    // 1. Monthly purchase value
    const monthlyValue = purchaseOrders
      .filter(p => p.status !== "Draft" && p.status !== "Cancelled" && (p.orderDate || "").startsWith(currentMonthPrefix))
      .reduce((sum, p) => sum + (p.total || 0), 0);

    // 2. Top Suppliers
    const topSups = [...suppliers]
      .sort((a, b) => (b.totalPurchases || 0) - (a.totalPurchases || 0))
      .slice(0, 5);

    // 3. Most Purchased Products
    const productQuantities: Record<number, { name: string; sku: string; qty: number }> = {};
    purchaseOrders
      .filter(p => p.status === "Completed" || p.status === "Partially Received")
      .forEach(po => {
        po.items.forEach(item => {
          if (!productQuantities[item.productId]) {
            productQuantities[item.productId] = { name: item.productName, sku: item.sku, qty: 0 };
          }
          productQuantities[item.productId].qty += item.receivedQuantity || 0;
        });
      });
    
    const topProducts = Object.values(productQuantities)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    return { monthlyValue, topSups, topProducts };
  }, [suppliers, purchaseOrders]);

  // Fetch suppliers from database
  const fetchSuppliers = async () => {
    try {
      const res = await fetch("/api/suppliers");
      if (res.ok) {
        const data = await res.json();
        setSuppliers(data);
      }
    } catch (err) {
      console.error("Failed to fetch suppliers:", err);
      setSuppliers([]);
    }
  };

  // Handlers
  const handleSaveSupplier = async (data: Partial<Supplier>) => {
    try {
      if (formSupplier === "new") {
        const res = await fetch("/api/suppliers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to create supplier");
        logAction("Create Supplier", `Created supplier ${json.name}`);
      } else if (formSupplier) {
        const res = await fetch(`/api/suppliers/${(formSupplier as Supplier).id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to update supplier");
        logAction("Edit Supplier", `Updated supplier ${json.name}`);
      }
      setFormSupplier(null);
      await fetchSuppliers();
      await fetchAuditLogsList();
    } catch (err: any) {
      alert(err.message || "Failed to save supplier");
    }
  };

  const handleRecordRepayment = async (paymentData: Omit<SupplierPayment, "id">) => {
    try {
      const res = await fetch(`/api/suppliers/${paymentData.supplierId}/payments`, {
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
      if (!res.ok) throw new Error(json.error || "Supplier payment failed");
      logAction("Record Payment", `Recorded payment of ${fmtINR(paymentData.amount)} to supplier`);
      setPaymentSupplier(null);
      await fetchSuppliers();
      await fetchAuditLogsList();

      if (profileSupplier && profileSupplier.id === paymentData.supplierId) {
        const detailsRes = await fetch(`/api/suppliers/${paymentData.supplierId}`);
        if (detailsRes.ok) {
          const detailsData = await detailsRes.json();
          setProfileDetails(detailsData);
        }
      }
    } catch (err: any) {
      alert(err.message || "Failed to record supplier payment");
    }
  };

  const updatePOStatus = async (poId: string, status: string, actionName?: string, comments?: string) => {
    try {
      const res = await fetch(`/api/purchases/${poId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, actionName, comments }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to update PO status");
      
      await fetchPOs();
      await fetchSuppliers();
      await fetchAuditLogsList();
      
      // Update viewingPO if open
      if (viewingPO?.id === poId) {
        const r = await fetch(`/api/purchases/${poId}`);
        if (r.ok) {
          const d = await r.json();
          setViewingPO(d);
        }
      }
      return true;
    } catch (err: any) {
      alert(err.message || "Failed to update PO status");
      return false;
    }
  };

  const handleCreatePO = async (poData: Omit<PurchaseOrder, "id" | "poNumber" | "total" | "subtotal" | "cgst" | "sgst"> & { status: "Draft" | "Pending Approval"; warehouseId?: string }) => {
    try {
      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: poData.supplierId,
          warehouseId: poData.warehouseId,
          warehouseName: poData.warehouse,
          orderDate: poData.orderDate,
          expectedDeliveryDate: poData.expectedDeliveryDate,
          status: poData.status,
          items: poData.items.map(item => ({
            productId: item.productId,
            quantity: item.quantity,
            purchasePrice: item.purchasePrice,
            gstRate: item.gstRate,
          })),
        }),
      });
      const resData = await res.json();
      if (!res.ok || !resData.success) {
        const errMsg = resData.error || (resData.details ? JSON.stringify(resData.details) : "Failed to create Purchase Order");
        throw new Error(errMsg);
      }
      await fetchPOs();
      await fetchSuppliers();
      await fetchAuditLogsList();
      setShowPOModal(false);
    } catch (err: any) {
      alert(err.message || "Failed to create PO");
    }
  };

  const handleDirectPurchase = async (purchaseData: {
    supplierId: string;
    warehouse: string;
    invoiceNo: string;
    invoiceDate: string;
    isPaid: boolean;
    items: {
      productId: string;
      quantity: number;
      purchasePrice: number;
      gstRate: number;
      batch: string;
      expiry: string;
    }[];
  }) => {
    try {
      const grnRes = await fetch("/api/grns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: purchaseData.supplierId,
          warehouseName: purchaseData.warehouse,
          receiptDate: purchaseData.invoiceDate,
          status: "Received",
          items: purchaseData.items.map(item => ({
            productId: item.productId,
            receivedQty: item.quantity,
            batch: item.batch,
            expiry: item.expiry || null,
          })),
        }),
      });
      const grnJson = await grnRes.json();
      if (!grnRes.ok) throw new Error(grnJson.error || "Direct purchase receipt failed");

      if (purchaseData.isPaid) {
        let subtotal = 0;
        let totalGst = 0;
        purchaseData.items.forEach(item => {
          const line = item.quantity * item.purchasePrice;
          subtotal += line;
          totalGst += line * (item.gstRate / 100);
        });
        const totalVal = parseFloat((subtotal + totalGst).toFixed(2));

        const payRes = await fetch(`/api/suppliers/${purchaseData.supplierId}/payments`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            method: "Bank Transfer",
            amount: totalVal,
            referenceNo: `SETTLE-${Date.now().toString().slice(-6)}`,
            note: `Immediate Settlement for Inv #${purchaseData.invoiceNo}`,
          }),
        });
        if (!payRes.ok) {
          const payJson = await payRes.json();
          console.error("Immediate settlement payment failed:", payJson.error);
        }
      }

      await fetchSuppliers();
      await fetchPOs();
      await fetchGRNs();
      await fetchPayments();
      await fetchMovements();
      await fetchAuditLogsList();

      setShowDirectPurchaseModal(false);
      alert("Direct Purchase recorded successfully! Inventory updated immediately.");
    } catch (err: any) {
      alert(err.message || "Failed to record direct purchase");
    }
  };

  const handleSaveGRN = async (grnData: any, commitStatus: "Draft" | "Received") => {
    try {
      const payload = {
        purchaseOrderId: grnPO?.id || grnData.purchaseOrderId || null,
        supplierId: grnData.supplierId,
        warehouseName: grnData.warehouse,
        receiptDate: grnData.receiptDate,
        status: commitStatus,
        items: grnData.items.map((item: any) => {
          const intakeQty = item.intakeQty !== undefined ? Number(item.intakeQty) : Number(item.receivedQty || 0);
          const receivedQty = (item.receivedQty !== undefined && Number(item.receivedQty) > 0) ? Number(item.receivedQty) : intakeQty;
          return {
            productId: item.productId,
            orderedQty: Number(item.orderedQty || 0),
            receivedQty: receivedQty,
            intakeQty: intakeQty,
            batchNo: item.batchNo || item.batch || "B-GEN",
            batch: item.batch || item.batchNo || "B-GEN",
            expiryDate: item.expiryDate || item.expiry || null,
            expiry: item.expiry || item.expiryDate || null,
          };
        }),
      };

      console.log("GRN Payload", payload);

      const res = await fetch("/api/grns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to commit GRN");

      await fetchSuppliers();
      await fetchPOs();
      await fetchGRNs();
      await fetchMovements();
      await fetchAuditLogsList();

      setGrnPO(null);
      alert(commitStatus === "Draft" ? "GRN Draft saved successfully." : "GRN committed successfully! Stock updated.");
    } catch (err: any) {
      alert(err.message || "Failed to save GRN");
    }
  };

  const handleSubmitForApproval = (poId: string) => {
    updatePOStatus(poId, "Pending Approval", "Submitted for Approval", "Submitted PO for manager approval");
  };

  const handleApprovePO = (poId: string, comments: string) => {
    updatePOStatus(poId, "Approved", "Approved", comments);
  };

  const handleRejectPO = (poId: string, comments: string) => {
    updatePOStatus(poId, "Rejected", "Rejected", comments);
  };

  const handleRequestChanges = (poId: string, comments: string) => {
    updatePOStatus(poId, "Draft", "Changes Requested", comments);
  };

  const handleIssuePO = (poId: string) => {
    updatePOStatus(poId, "Ordered", "PO Issued (Ordered)", "Issued Purchase Order to supplier");
  };

  const handleCancelPO = (poId: string) => {
    if (confirm("Are you sure you want to CANCEL this Purchase Order?")) {
      updatePOStatus(poId, "Cancelled", "Cancelled", "PO cancelled by user");
    }
  };

  const handleExportSuppliers = () => {
    const hdr = ["Supplier ID", "Name", "Mobile", "GSTIN", "Address", "Type", "Total Purchased", "Outstanding Payable", "Status"];
    const rows = suppliers.map(s => [s.id, s.name, s.phone, s.gstNumber, s.address, s.supplierType || "Wholesaler", s.totalPurchases, s.outstandingPayable, s.status]);
    const csv = [hdr, ...rows].map(r => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "billmaster_suppliers.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // CSV Import implementation
  const handleImportCSV = (csvText: string) => {
    const lines = csvText.split("\n");
    const newSups: Supplier[] = [];
    
    lines.forEach(line => {
      if (!line.trim()) return;
      const parts = line.split(",").map(p => p.trim());
      if (parts.length >= 2 && parts[0]) {
        newSups.push({
          id: Date.now() + Math.random(),
          name: parts[0],
          phone: parts[1],
          gstNumber: parts[2] || "",
          address: parts[3] || "",
          supplierType: (parts[4] as any) || "Wholesaler",
          totalPurchases: 0,
          outstandingPayable: 0,
          lastPurchaseDate: "—",
          status: "Active",
          joinedDate: new Date().toISOString().split("T")[0]
        });
      }
    });
    
    if (newSups.length > 0) {
      const updated = [...newSups, ...suppliers];
      setSuppliers(updated);
      store.saveSuppliers(updated);
      alert(`Successfully imported ${newSups.length} suppliers!`);
      setShowImportModal(false);
    } else {
      alert("No valid rows found. Please check CSV format.");
    }
  };

  if (!mounted) {
    return (
      <SidebarLayout>
        <div className="p-8 flex items-center justify-center h-64">
          <div className="flex flex-col items-center gap-3 text-slate-400">
            <RefreshCw size={28} className="animate-spin text-emerald-500" />
            <p className="text-sm font-semibold">Loading suppliers data…</p>
          </div>
        </div>
      </SidebarLayout>
    );
  }

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Supplier &amp; Purchase Management</>} subtitle="Manage vendors, purchase logs, goods receipts (GRN), and trade liabilities ledger.">
          {/* Simulated Role Selector */}<div className="flex items-center gap-1.5">
              <span className="text-[9px] text-slate-400 font-extrabold uppercase">Role:</span>
              <select value={userRole} onChange={e => setUserRole(e.target.value as any)}
                className="bg-white border border-slate-200 rounded-lg text-[11px] font-bold text-slate-700 px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-violet-500">
                <option value="Admin">Admin</option>
                <option value="Manager">Manager</option>
                <option value="PurchaseExecutive">Purchase Executive</option>
                <option value="StoreStaff">Store Staff</option>
              </select>
            </div><button onClick={() => setShowImportModal(true)} disabled={userRole === "StoreStaff" || userRole === "Manager"}
              className={`h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold flex items-center gap-1.5 bg-white ${userRole === "StoreStaff" || userRole === "Manager" ? "opacity-50 cursor-not-allowed" : "hover:bg-slate-50"}`}>
              <Upload size={12} className="text-slate-400" /> Import
            </button><button onClick={handleExportSuppliers} className="h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 bg-white">
              <Download size={12} className="text-slate-400" /> Export
            </button><button onClick={() => setFormSupplier("new")} disabled={userRole === "StoreStaff"}
              className={`h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold flex items-center gap-1.5 bg-white ${userRole === "StoreStaff" ? "opacity-50 cursor-not-allowed" : "hover:bg-slate-50"}`}>
              <UserPlus size={12} className="text-slate-400" /> Add Supplier
            </button><button onClick={() => setShowDirectPurchaseModal(true)} disabled={userRole === "StoreStaff" || userRole === "Manager"}
              className={`h-8 px-3 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 ${userRole === "StoreStaff" || userRole === "Manager" ? "bg-slate-300 cursor-not-allowed" : "bg-violet-600 hover:bg-violet-700"}`}>
              <PackageOpen size={12} /> Direct Entry
            </button><button onClick={() => setShowPOModal(true)} disabled={userRole === "StoreStaff" || userRole === "Manager"}
              className={`h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all ${userRole === "StoreStaff" || userRole === "Manager" ? "bg-slate-300 cursor-not-allowed" : "bg-violet-600 hover:bg-violet-700 active:scale-95"}`}>
              <Plus size={12} /> New PO
            </button>
        </PageHeader>
        <div className="bm-page-body">
        

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{stats.total}</b> total suppliers</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{stats.active}</b> active</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{fmtINR(stats.totalPurchaseValue)}</b> total purchases</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-amber-700"><b className="text-[13px]">{stats.pendingPOs}</b> pending POs</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-rose-600"><b className="text-[13px]">{stats.awaitingReceipt}</b> awaiting receipt</span>
          <span className="w-px h-4 bg-slate-200" />
          <button
            onClick={() => setPayableFilter(f => !f)}
            className={`flex items-center gap-1 text-rose-600 rounded-md -my-1 -mx-1.5 px-1.5 py-1 transition-colors ${payableFilter ? "bg-rose-50 ring-1 ring-rose-200" : "hover:bg-rose-50/60"}`}
          >
            <b className="text-[13px]">{fmtINR(stats.outstandingDues)}</b> outstanding dues
          </button>
        </div>

        {/* Switch Section Tab */}
        <div className="flex gap-1.5 flex-wrap">
          <button onClick={() => setActiveTab("suppliers")} className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all flex items-center gap-1.5 ${activeTab === "suppliers" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            🤝 Suppliers Directory
          </button>
          <button onClick={() => setActiveTab("purchaseOrders")} className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all flex items-center gap-1.5 ${activeTab === "purchaseOrders" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            📋 Purchase Orders (POs)
          </button>
          <button onClick={() => setActiveTab("grn")} className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all flex items-center gap-1.5 ${activeTab === "grn" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            🧾 Goods Receipt (GRN)
          </button>
          <button onClick={() => setActiveTab("analytics")} className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all flex items-center gap-1.5 ${activeTab === "analytics" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            📊 Purchase Analytics
          </button>
        </div>

        {/* ─── TAB 1: SUPPLIERS DIRECTORY ─────────────────────────────────── */}
        {activeTab === "suppliers" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Filter controls */}
            <div className="flex flex-wrap gap-2 items-center">
              <div className="relative flex-1 min-w-52">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" value={search} onChange={e => setSearch(e.target.value)}
                  placeholder="Search supplier, phone, GST..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500" />
              </div>

              <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500">
                <option value="All">All Statuses</option>
                <option>Active</option>
                <option>Inactive</option>
              </select>

              <button onClick={() => setPayableFilter(v => !v)}
                className={`h-9 px-3 rounded-lg border text-[11.5px] font-bold flex items-center gap-1.5 transition-colors ${payableFilter ? "bg-rose-600 text-white border-rose-600" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <IndianRupee size={12} /> Dues Pending Only
              </button>

              <span className="ml-auto text-[11px] text-slate-400 font-semibold">
                {filteredSuppliers.length} / {suppliers.length} suppliers
              </span>
            </div>

            {/* Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                      <th className="py-2.5 px-3 text-left">Supplier</th>
                      <th className="py-2.5 text-left">Mobile</th>
                      <th className="py-2.5 text-left">GST Number</th>
                      <th className="py-2.5 text-left">Supplier Type</th>
                      <th className="py-2.5 text-right">Total Purchased</th>
                      <th className="py-2.5 text-right">Outstanding Payable</th>
                      <th className="py-2.5 text-left pl-5">Last PO Date</th>
                      <th className="py-2.5 text-center">Status</th>
                      <th className="py-2.5 text-center px-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                    {filteredSuppliers.map(s => (
                      <tr key={s.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-2 px-3 font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                              {s.name?.charAt(0) || "?"}
                            </div>
                            <span>{s.name}</span>
                          </div>
                        </td>
                        <td className="py-2 font-mono text-slate-600">{s.phone}</td>
                        <td className="py-2 font-mono text-slate-500">{s.gstNumber || "—"}</td>
                        <td className="py-2 text-slate-600 font-bold">{s.supplierType || "Wholesaler"}</td>
                        <td className="py-2 text-right font-extrabold text-slate-700">{fmtINR(s.totalPurchases || 0)}</td>
                        <td className="py-2 text-right font-black">
                          <span className={s.outstandingPayable > 0 ? "text-rose-600" : "text-emerald-600 font-bold"}>
                            {s.outstandingPayable > 0 ? fmtINR(s.outstandingPayable) : "✓ Clear"}
                          </span>
                        </td>
                        <td className="py-2 text-left pl-5 text-slate-500 font-medium">{s.lastPurchaseDate}</td>
                        <td className="py-2 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${s.status === "Active" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{s.status}</span>
                        </td>
                        <td className="py-2 text-center px-3">
                          <div className="flex items-center justify-center gap-2">
                            <div className="inline-flex gap-1">
                              <button onClick={() => setProfileSupplier(s)} title="View Profile" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"><Eye size={12} /></button>
                              {userRole !== "StoreStaff" && (
                                <button onClick={() => setFormSupplier(s)} title="Edit" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"><Edit2 size={12} /></button>
                              )}
                              {(userRole === "Admin" || userRole === "Manager") && (
                                <button onClick={() => setPaymentSupplier(s)} title="Record Payment" className="p-1.5 rounded-lg hover:bg-emerald-50 text-slate-400 hover:text-emerald-700 transition-colors"><IndianRupee size={12} /></button>
                              )}
                            </div>
                            {(userRole === "Admin" || userRole === "Manager") && (
                              <button onClick={() => setPaymentSupplier(s)} className="px-2 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white font-bold text-[9px] transition-all">Record Payment</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredSuppliers.length === 0 && (
                      <tr><td colSpan={9} className="py-12 text-center text-slate-400 font-medium">No suppliers found.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 2: PURCHASE ORDERS ─────────────────────────────────────── */}
        {activeTab === "purchaseOrders" && (
          <div className="space-y-4 animate-in fade-in duration-200">
            {/* Filter controls */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap gap-3 items-center font-sans">
              <div className="relative flex-1 min-w-52">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" value={poSearch} onChange={e => setPoSearch(e.target.value)}
                  placeholder="Search PO number or supplier name..."
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none" />
              </div>

              <select value={poStatusFilter} onChange={e => setPoStatusFilter(e.target.value)}
                className="h-9 bg-slate-50 border border-slate-200 rounded-lg px-3 text-xs font-semibold text-slate-700 focus:outline-none">
                <option value="All">All Statuses</option>
                <option>Draft</option>
                <option>Ordered</option>
                <option>Partially Received</option>
                <option>Completed</option>
                <option>Cancelled</option>
              </select>

              <select value={poWarehouseFilter} onChange={e => setPoWarehouseFilter(e.target.value)}
                className="h-9 bg-slate-50 border border-slate-200 rounded-lg px-3 text-xs font-semibold text-slate-700 focus:outline-none">
                <option value="All">All Warehouses</option>
                <option>Main Store</option>
                <option>Warehouse A</option>
                <option>Warehouse B</option>
              </select>

              <span className="ml-auto text-[11px] text-slate-400 font-semibold">
                {filteredPOs.length} POs found
              </span>
            </div>

            {/* Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                      <th className="py-3 px-4 text-left">PO Number</th>
                      <th className="py-3 text-left">Supplier</th>
                      <th className="py-3 text-left">Warehouse</th>
                      <th className="py-3 text-center">Order Date</th>
                      <th className="py-3 text-center">Expected Delivery</th>
                      <th className="py-3 text-right">Items</th>
                      <th className="py-3 text-right">Total Value</th>
                      <th className="py-3 text-center">Status</th>
                      <th className="py-3 text-center px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                    {filteredPOs.map(po => {
                      const awaitingIntake = po.status === "Ordered" || po.status === "Partially Received";
                      return (
                        <tr key={po.id} className="hover:bg-slate-50/50 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900">{po.poNumber}</td>
                          <td className="py-3.5 font-bold text-slate-800">{po.supplierName}</td>
                          <td className="py-3.5">
                            <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                              <Building2 size={11} className="text-slate-400" />
                              {po.warehouse}
                            </span>
                          </td>
                          <td className="py-3.5 text-center text-slate-500 font-medium">{po.orderDate}</td>
                          <td className="py-3.5 text-center text-slate-500 font-medium">{po.expectedDeliveryDate}</td>
                          <td className="py-3.5 text-right font-semibold text-slate-600">{po.items?.length || 0} items</td>
                          <td className="py-3.5 text-right font-black text-slate-900">{fmtINR(po.total || 0)}</td>
                          <td className="py-3.5 text-center">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${
                              po.status === "Completed" ? "bg-emerald-50 border-emerald-200 text-emerald-700" :
                              po.status === "Ordered" ? "bg-blue-50 border-blue-200 text-blue-700" :
                              po.status === "Partially Received" ? "bg-amber-50 border-amber-200 text-amber-700" :
                              po.status === "Cancelled" ? "bg-rose-50 border-rose-200 text-rose-700" : "bg-slate-50 text-slate-500"
                            }`}>{po.status}</span>
                          </td>
                          <td className="py-3.5 text-center px-4">
                            <div className="flex items-center justify-center gap-2">
                              <div className="inline-flex gap-1.5">
                                <button onClick={() => setViewingPO(po)} title="View details" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"><Eye size={13} /></button>
                                {(po.status === "Draft" || po.status === "Ordered" || po.status === "Rejected") && (userRole === "Admin" || userRole === "PurchaseExecutive") && (
                                  <button onClick={() => handleCancelPO(po.id)} title="Cancel PO" className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600"><X size={13} /></button>
                                )}
                              </div>
                              {/* Contextual Action Buttons */}
                              {(po.status === "Draft" || po.status === "Rejected") && (userRole === "PurchaseExecutive" || userRole === "Admin") && (
                                <button onClick={() => handleSubmitForApproval(po.id)} className="px-2 py-0.5 rounded border border-slate-900 text-slate-900 font-bold text-[9px] hover:bg-slate-50 transition-all shadow-xs">
                                  Submit
                                </button>
                              )}
                              {po.status === "Pending Approval" && (userRole === "Manager" || userRole === "Admin") && (
                                <button onClick={() => setViewingPO(po)} className="px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[9px] transition-all shadow-xs">
                                  Review
                                </button>
                              )}
                              {po.status === "Approved" && (userRole === "PurchaseExecutive" || userRole === "Admin") && (
                                <button onClick={() => handleIssuePO(po.id)} className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[9px] transition-all shadow-xs">
                                  Issue PO
                                </button>
                              )}
                              {awaitingIntake && (userRole === "StoreStaff" || userRole === "Admin") && (
                                <button onClick={() => setGrnPO(po)} title="Receive Goods (GRN)" className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-700 text-white font-bold text-[9px] flex items-center gap-1 shadow-xs transition-all">
                                  <PackageCheck size={11} /> Receive Goods
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredPOs.length === 0 && (
                      <tr><td colSpan={9} className="py-12 text-center text-slate-400 font-medium">No Purchase Orders found.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 4: GOODS RECEIPT (GRN) ──────────────────────────────────── */}
        {activeTab === "grn" && (
          <div className="space-y-4 animate-in fade-in duration-200 font-sans">
            {/* Filter & Actions Bar */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap gap-3 items-center">
              <div className="flex items-center gap-2">
                <button onClick={() => setShowNewGRNModal("po")} disabled={userRole !== "Admin" && userRole !== "StoreStaff"}
                  className={`h-8 px-3 rounded-lg border border-slate-200 text-xs font-semibold flex items-center gap-1.5 bg-white shadow-xs ${userRole !== "Admin" && userRole !== "StoreStaff" ? "opacity-50 cursor-not-allowed" : "hover:bg-slate-50"}`}>
                  <PackageCheck size={14} className="text-emerald-600" /> Receive Against PO
                </button>
                <button onClick={() => setShowNewGRNModal("direct")} disabled={userRole !== "Admin" && userRole !== "StoreStaff"}
                  className={`h-8 px-3 rounded-lg text-white text-xs font-bold flex items-center gap-1.5 shadow-xs ${userRole !== "Admin" && userRole !== "StoreStaff" ? "bg-slate-300 cursor-not-allowed" : "bg-violet-600 hover:bg-violet-700"}`}>
                  <Plus size={14} /> Direct Goods Receipt
                </button>
              </div>
              <span className="ml-auto text-[11px] text-slate-400 font-semibold">
                {grns.length} Goods Receipt Notes logged
              </span>
            </div>

            {/* GRN List Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                      <th className="py-3 px-4 text-left">GRN Number</th>
                      <th className="py-3 text-left">PO Reference</th>
                      <th className="py-3 text-left">Supplier</th>
                      <th className="py-3 text-left">Warehouse</th>
                      <th className="py-3 text-center">Receipt Date</th>
                      <th className="py-3 text-right">Items Count</th>
                      <th className="py-3 text-center">Status</th>
                      <th className="py-3 text-center px-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                    {grns.map(g => (
                      <tr key={g.id} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">{g.grnNumber}</td>
                        <td className="py-3.5 font-mono">
                          {g.poNumber === "Direct" ? (
                            <span className="text-slate-400 font-semibold italic">Direct Delivery</span>
                          ) : (
                            <span className="text-blue-600 font-bold hover:underline cursor-pointer" onClick={() => {
                              const po = purchaseOrders.find(p => p.poNumber === g.poNumber);
                              if (po) setViewingPO(po);
                            }}>{g.poNumber}</span>
                          )}
                        </td>
                        <td className="py-3.5 text-slate-800 font-bold">{g.supplierName}</td>
                        <td className="py-3.5 text-slate-600">{g.warehouse}</td>
                        <td className="py-3.5 text-center text-slate-500 font-medium">{g.receiptDate}</td>
                        <td className="py-3.5 text-right text-slate-600 font-semibold">{g.items?.length || 0} items</td>
                        <td className="py-3.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${
                            g.status === "Received" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-amber-50 border-amber-200 text-amber-700"
                          }`}>{g.status}</span>
                        </td>
                        <td className="py-3.5 text-center px-4">
                          <div className="flex items-center justify-center gap-1.5">
                            <button onClick={() => setViewingGRN(g)} title="View Receipt" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"><Eye size={13} /></button>
                            {g.status === "Draft" && (userRole === "Admin" || userRole === "StoreStaff") && (
                              <button onClick={() => setEditingGRN(g)} className="px-2 py-0.5 rounded bg-violet-600 hover:bg-violet-700 text-white font-bold text-[9px] transition-all shadow-xs">
                                Process Draft
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {grns.length === 0 && (
                      <tr><td colSpan={8} className="py-12 text-center text-slate-400 font-medium">No Goods Receipt Notes found.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ─── TAB 3: PURCHASE ANALYTICS ──────────────────────────────────── */}
        {activeTab === "analytics" && (
          <div className="space-y-6 animate-in fade-in duration-200 font-sans">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <p className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wide">Monthly Purchase Value</p>
                <p className="text-2xl font-black text-slate-900 mt-1">{fmtINR(analytics.monthlyValue)}</p>
                <p className="text-[10px] text-slate-400 font-semibold mt-1">For {new Date().toLocaleString("en-US", { month: "long", year: "numeric" })}</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
                <p className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wide">Outstanding Supplier Dues</p>
                <p className="text-2xl font-black text-rose-600 mt-1">{fmtINR(stats.outstandingDues)}</p>
                <p className="text-[10px] text-slate-400 font-semibold mt-1">Pending vendor payables</p>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs col-span-2">
                <p className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wide">Purchase Orders Repayment Ratio</p>
                <div className="flex items-center gap-4 mt-2">
                  <div className="flex-1 h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500" style={{ width: `${stats.totalPurchaseValue > 0 ? ((stats.totalPurchaseValue - stats.outstandingDues) / stats.totalPurchaseValue * 100) : 100}%` }} />
                  </div>
                  <span className="text-sm font-black text-slate-800">
                    {stats.totalPurchaseValue > 0 ? ((stats.totalPurchaseValue - stats.outstandingDues) / stats.totalPurchaseValue * 100).toFixed(0) : "100"}% Paid
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Top Suppliers */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <TrendingUp size={16} className="text-emerald-600" />
                    Top Suppliers (By Purchase Volume)
                  </h4>
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Valuation</span>
                </div>
                <div className="space-y-3 font-semibold text-xs text-slate-700">
                  {analytics.topSups.map((sup, idx) => (
                    <div key={sup.id} className="flex justify-between items-center bg-slate-50/50 p-2 border border-slate-100 rounded-lg">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-900 text-white font-black text-[10px] flex items-center justify-center">{idx + 1}</span>
                        <span className="font-bold text-slate-900">{sup.name}</span>
                        <span className="text-[9px] px-1.5 py-0.2 bg-slate-100 border border-slate-200 text-slate-500 rounded">{sup.supplierType || "Wholesaler"}</span>
                      </div>
                      <span className="font-extrabold text-slate-900">{fmtINR(sup.totalPurchases || 0)}</span>
                    </div>
                  ))}
                  {analytics.topSups.length === 0 && <p className="text-slate-400 text-center py-6">No supplier transactions yet.</p>}
                </div>
              </div>

              {/* Most Purchased Products */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                    <Boxes size={16} className="text-blue-600" />
                    Most Purchased Products (By Qty Received)
                  </h4>
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Quantity</span>
                </div>
                <div className="space-y-3 font-semibold text-xs text-slate-700">
                  {analytics.topProducts.map((prod, idx) => (
                    <div key={idx} className="flex justify-between items-center bg-slate-50/50 p-2 border border-slate-100 rounded-lg">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-slate-900 text-white font-black text-[10px] flex items-center justify-center">{idx + 1}</span>
                        <div>
                          <p className="font-bold text-slate-900">{prod.name}</p>
                          <p className="text-[9px] text-slate-400 font-mono mt-0.5">{prod.sku}</p>
                        </div>
                      </div>
                      <span className="font-extrabold text-slate-900">{prod.qty} units</span>
                    </div>
                  ))}
                  {analytics.topProducts.length === 0 && <p className="text-slate-400 text-center py-6">No goods received yet.</p>}
                </div>
              </div>
            </div>

            {/* System Audit Logs Timeline */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <ListTodo size={16} className="text-slate-600" />
                  System Audit Logs (Recent Actions)
                </h4>
                <button onClick={() => {
                  if (confirm("Are you sure you want to clear system audit logs?")) {
                    setAuditLogs([]);
                    store.saveAuditLogs([]);
                  }
                }} className="text-[10px] text-slate-400 hover:text-rose-600 font-bold uppercase transition-colors">
                  Clear Logs
                </button>
              </div>
              <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
                {auditLogs.map(log => (
                  <div key={log.id} className="flex items-start gap-3 text-xs border-l-2 border-slate-100 pl-3 ml-2 relative">
                    <div className="absolute -left-[5px] top-1.5 w-2 h-2 rounded-full bg-slate-400" />
                    <div className="flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-slate-900">{log.user}</span>
                        <span className={`px-1.5 py-0.2 rounded text-[9px] font-bold border ${
                          log.role === "Admin" ? "bg-purple-50 border-purple-200 text-purple-700" :
                          log.role === "Manager" ? "bg-blue-50 border-blue-200 text-blue-700" :
                          log.role === "Purchase Executive" ? "bg-amber-50 border-amber-200 text-amber-700" :
                          "bg-emerald-50 border-emerald-200 text-emerald-700"
                        }`}>{log.role}</span>
                        <span className="text-[10px] text-slate-400 font-bold font-mono ml-auto">{log.timestamp}</span>
                      </div>
                      <p className="font-bold text-slate-800">{log.action}</p>
                      <p className="text-slate-500 font-medium leading-relaxed">{log.details}</p>
                    </div>
                  </div>
                ))}
                {auditLogs.length === 0 && (
                  <p className="text-slate-400 text-center py-6">No audit log entries recorded.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ─── MODAL: VIEW PO DETAILS ───────────────────────────────────────── */}
        {viewingPO && (
          <PODetailsModal
            po={viewingPO}
            userRole={userRole}
            onClose={() => setViewingPO(null)}
            onSubmitForApproval={handleSubmitForApproval}
            onApprove={handleApprovePO}
            onReject={handleRejectPO}
            onRequestChanges={handleRequestChanges}
            onIssue={handleIssuePO} />
        )}

        {/* ─── MODAL CONTROLLERS ───────────────────────────────────────────── */}
        {formSupplier && (
          <SupplierFormModal
            supplier={formSupplier === "new" ? null : formSupplier}
            onClose={() => setFormSupplier(null)}
            onSave={handleSaveSupplier} />
        )}

        {paymentSupplier && (
          <PaymentModal
            supplier={paymentSupplier}
            onClose={() => setPaymentSupplier(null)}
            onSave={handleRecordRepayment} />
        )}

        {profileSupplier && (
          <SupplierProfile
            supplier={profileSupplier}
            profileDetails={profileDetails}
            onClose={() => setProfileSupplier(null)}
            onAddPayment={() => {
              setPaymentSupplier(profileSupplier);
              setProfileSupplier(null);
            }} />
        )}

        {showPOModal && (
          <POModal
            suppliers={suppliers}
            products={products}
            warehouses={warehouses}
            onClose={() => setShowPOModal(false)}
            onSave={handleCreatePO} />
        )}

        {showDirectPurchaseModal && (
          <DirectPurchaseModal
            suppliers={suppliers}
            products={products}
            onClose={() => setShowDirectPurchaseModal(false)}
            onSave={handleDirectPurchase} />
        )}

        {showImportModal && (
          <ImportModal
            onClose={() => setShowImportModal(false)}
            onImport={handleImportCSV} />
        )}

        {grnPO && (
          <NewGRNModal
            initialMode="po"
            initialPO={grnPO}
            suppliers={suppliers}
            products={products}
            purchaseOrders={purchaseOrders}
            onClose={() => setGrnPO(null)}
            onSave={handleSaveGRN} />
        )}

        {showNewGRNModal && (
          <NewGRNModal
            initialMode={showNewGRNModal}
            suppliers={suppliers}
            products={products}
            purchaseOrders={purchaseOrders}
            onClose={() => setShowNewGRNModal(null)}
            onSave={handleSaveGRN} />
        )}

        {editingGRN && (
          <NewGRNModal
            initialMode={editingGRN.poNumber === "Direct" ? "direct" : "po"}
            initialGRN={editingGRN}
            suppliers={suppliers}
            products={products}
            purchaseOrders={purchaseOrders}
            onClose={() => setEditingGRN(null)}
            onSave={handleSaveGRN} />
        )}

        {viewingGRN && (
          <ViewGRNModal
            grn={viewingGRN}
            onClose={() => setViewingGRN(null)} />
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
