"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import PurchaseModuleTabs from "@/components/PurchaseModuleTabs";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  PackageCheck,
  Search,
  Plus,
  RefreshCw,
  Download,
  Printer,
  Eye,
  Check,
  X,
  Ban,
  FileText,
  Warehouse,
  Truck,
  Building2,
  Calendar,
  AlertTriangle,
  Boxes,
  DollarSign,
  TrendingUp,
  ShieldCheck,
  CheckCircle2,
  PackageX,
  Receipt
} from "lucide-react";

interface GRNRecord {
  id: string;
  grnNumber: string;
  receiptDate: string;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  vehicleNumber?: string | null;
  transporterName?: string | null;
  remarks?: string | null;
  subtotal: number;
  taxAmount: number;
  freightCharges: number;
  otherCharges: number;
  totalAmount: number;
  status: string;
  createdAt: string;
  supplier: { id: string; name: string; phone?: string };
  warehouse: { id: string; name: string };
  purchaseOrder?: { id: string; poNumber: string } | null;
  items: any[];
}

export default function GoodsReceiptNotePage() {
  return (
    <PermissionGuard permission="products.view">
      <GRNContent />
    </PermissionGuard>
  );
}

function GRNContent() {
  // Data States
  const [grnList, setGrnList] = useState<GRNRecord[]>([]);
  const [summaryStats, setSummaryStats] = useState({
    total: 0,
    pendingReceipts: 0,
    received: 0,
    partiallyReceived: 0,
    cancelled: 0,
    totalValue: 0,
  });
  const [loading, setLoading] = useState(true);

  // Metadata States
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; sku: string; purchasePrice: number }[]>([]);
  const [approvedPOs, setApprovedPOs] = useState<{ id: string; poNumber: string; supplierId: string; warehouseId: string; items: any[] }[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  // Modal States
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedGRN, setSelectedGRN] = useState<GRNRecord | null>(null);

  // Invoice Creation from GRN States
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [invoiceGRN, setInvoiceGRN] = useState<GRNRecord | null>(null);
  const [supplierInvoiceNum, setSupplierInvoiceNum] = useState("");
  const [invoiceSubmitting, setInvoiceSubmitting] = useState(false);

  const handleCreateInvoiceFromGRNSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceGRN) return;
    if (!supplierInvoiceNum.trim()) {
      return triggerToast("Supplier Invoice Number is required", "error");
    }

    setInvoiceSubmitting(true);
    try {
      const res = await fetch("/api/purchase-invoices/from-grn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goodsReceiptId: invoiceGRN.id,
          supplierInvoiceNumber: supplierInvoiceNum.trim(),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to generate Purchase Invoice from GRN");
      }

      triggerToast(`Purchase Invoice ${json.data.invoiceNumber} created & posted! Accounts Payable updated.`, "success");
      setIsInvoiceModalOpen(false);
      setIsDetailOpen(false);
      fetchGRNs();
    } catch (err: any) {
      triggerToast(err.message || "Failed to create invoice from GRN", "error");
    } finally {
      setInvoiceSubmitting(false);
    }
  };

  // Create Form State
  const [formData, setFormData] = useState({
    supplierId: "",
    warehouseId: "",
    purchaseOrderId: "",
    invoiceNumber: "",
    invoiceDate: "",
    vehicleNumber: "",
    transporterName: "",
    freightCharges: 0,
    otherCharges: 0,
    remarks: "",
  });

  const [formItems, setFormItems] = useState<any[]>([
    {
      productId: "",
      orderedQty: 10,
      receivedQty: 10,
      acceptedQty: 10,
      rejectedQty: 0,
      damagedQty: 0,
      purchasePrice: 100,
      gstRate: 18,
      batchNumber: "",
      manufacturingDate: "",
      expiryDate: "",
    },
  ]);

  const [submitLoading, setSubmitLoading] = useState(false);

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch GRN List
  const fetchGRNs = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        status: statusFilter,
        supplierId: supplierFilter,
        warehouseId: warehouseFilter,
        startDate,
        endDate,
        search: searchQuery,
      });

      const res = await fetch(`/api/grn?${params}`);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const json = await res.json();

      setGrnList(json.data || []);
      if (json.summaryStats) setSummaryStats(json.summaryStats);
    } catch (err: any) {
      console.error("Fetch GRNs error:", err);
      triggerToast("Failed to load Goods Receipt Notes", "error");
    } finally {
      setLoading(false);
    }
  };

  // Load Metadata (Suppliers, Warehouses, Products, Approved POs)
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [suppRes, whRes, prodRes, poRes] = await Promise.all([
          fetch("/api/suppliers"),
          fetch("/api/warehouses"),
          fetch("/api/products"),
          fetch("/api/purchase-orders?status=Approved"),
        ]);

        if (suppRes.ok) {
          const supps = await suppRes.json();
          setSuppliers(Array.isArray(supps) ? supps.map((s: any) => ({ id: s.id, name: s.name })) : []);
        }
        if (whRes.ok) {
          const whs = await whRes.json();
          setWarehouses(whs.map((w: any) => ({ id: w.id, name: w.name })));
        }
        if (prodRes.ok) {
          const prods = await prodRes.json();
          setProducts((prods.products || prods).map((p: any) => ({ id: p.id, name: p.name, sku: p.sku, purchasePrice: Number(p.purchasePrice || 0) })));
        }
        if (poRes.ok) {
          const pos = await poRes.json();
          setApprovedPOs(pos.data || []);
        }
      } catch (err) {
        console.error("Error loading metadata:", err);
      }
    }
    loadMetadata();
  }, []);

  useEffect(() => {
    fetchGRNs();
  }, [statusFilter, supplierFilter, warehouseFilter, startDate, endDate, searchQuery]);

  // Handle PO Link Selection in Form
  const handleSelectPO = (poId: string) => {
    setFormData((prev) => ({ ...prev, purchaseOrderId: poId }));
    if (!poId) return;

    const po = approvedPOs.find((p) => p.id === poId);
    if (po) {
      setFormData((prev) => ({
        ...prev,
        purchaseOrderId: poId,
        supplierId: po.supplierId,
        warehouseId: po.warehouseId,
      }));

      if (po.items && po.items.length > 0) {
        const populatedItems = po.items.map((item: any) => {
          const pending = Math.max(0, item.quantity - (item.receivedQuantity || 0));
          return {
            purchaseItemId: item.id,
            productId: item.productId,
            orderedQty: item.quantity,
            pendingQty: pending,
            receivedQty: pending,
            acceptedQty: pending,
            rejectedQty: 0,
            damagedQty: 0,
            purchasePrice: Number(item.purchasePrice || 0),
            gstRate: Number(item.gstRate || 0),
            batchNumber: `BATCH-PO-${po.poNumber}-${item.productId.slice(-4).toUpperCase()}`,
            manufacturingDate: "",
            expiryDate: "",
          };
        });
        setFormItems(populatedItems);
      }
    }
  };

  // Update Line Item in Form
  const updateFormItem = (index: number, field: string, value: any) => {
    setFormItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };

      // Auto update acceptedQty if receivedQty changes
      if (field === "receivedQty") {
        const rQty = parseInt(value, 10) || 0;
        const rej = copy[index].rejectedQty || 0;
        const dam = copy[index].damagedQty || 0;
        copy[index].acceptedQty = Math.max(0, rQty - rej - dam);
      }

      return copy;
    });
  };

  // Add Item to Form Grid
  const addFormItem = () => {
    const defaultProduct = products[0];
    setFormItems((prev) => [
      ...prev,
      {
        productId: defaultProduct ? defaultProduct.id : "",
        orderedQty: 10,
        receivedQty: 10,
        acceptedQty: 10,
        rejectedQty: 0,
        damagedQty: 0,
        purchasePrice: defaultProduct ? defaultProduct.purchasePrice : 100,
        gstRate: 18,
        batchNumber: "",
        manufacturingDate: "",
        expiryDate: "",
      },
    ]);
  };

  // Remove Item from Form Grid
  const removeFormItem = (index: number) => {
    if (formItems.length === 1) return triggerToast("GRN must have at least one item", "error");
    setFormItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Calculated Grand Total for Form
  const formCalculatedTotals = useMemo(() => {
    let subtotal = 0;
    let totalTax = 0;

    for (const item of formItems) {
      const accepted = item.acceptedQty !== undefined ? item.acceptedQty : item.receivedQty;
      const lineGross = (accepted || 0) * (item.purchasePrice || 0);
      const tax = (lineGross * (item.gstRate || 0)) / 100;
      subtotal += lineGross;
      totalTax += tax;
    }

    const freight = Number(formData.freightCharges || 0);
    const other = Number(formData.otherCharges || 0);
    const grandTotal = subtotal + totalTax + freight + other;

    return { subtotal, totalTax, freight, other, grandTotal };
  }, [formItems, formData.freightCharges, formData.otherCharges]);

  // Create GRN Submit
  const handleCreateGRN = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.supplierId) return triggerToast("Please select a Supplier", "error");
    if (!formData.warehouseId) return triggerToast("Please select a Target Warehouse", "error");

    setSubmitLoading(true);
    try {
      const payload = {
        supplierId: formData.supplierId,
        warehouseId: formData.warehouseId,
        purchaseOrderId: formData.purchaseOrderId || undefined,
        invoiceNumber: formData.invoiceNumber.trim() || undefined,
        invoiceDate: formData.invoiceDate || undefined,
        vehicleNumber: formData.vehicleNumber.trim() || undefined,
        transporterName: formData.transporterName.trim() || undefined,
        freightCharges: Number(formData.freightCharges || 0),
        otherCharges: Number(formData.otherCharges || 0),
        remarks: formData.remarks.trim() || undefined,
        items: formItems.map((i) => {
          const intakeQty = i.intakeQty !== undefined ? Number(i.intakeQty) : Number(i.receivedQty || 0);
          const receivedQty = (i.receivedQty !== undefined && Number(i.receivedQty) > 0) ? Number(i.receivedQty) : intakeQty;
          return {
            productId: i.productId,
            orderedQty: Number(i.orderedQty || i.receivedQty || 0),
            receivedQty: receivedQty,
            intakeQty: intakeQty,
            acceptedQty: Number(i.acceptedQty !== undefined ? i.acceptedQty : receivedQty),
            rejectedQty: Number(i.rejectedQty || 0),
            damagedQty: Number(i.damagedQty || 0),
            purchasePrice: Number(i.purchasePrice),
            gstRate: Number(i.gstRate || 0),
            batchNo: i.batchNumber ? i.batchNumber.trim() : undefined,
            batchNumber: i.batchNumber ? i.batchNumber.trim() : undefined,
            manufacturingDate: i.manufacturingDate || undefined,
            expiryDate: i.expiryDate || undefined,
          };
        }),
      };

      console.log("GRN Payload", payload);

      const res = await fetch("/api/grn", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to create Goods Receipt Note");
      }

      triggerToast(`GRN #${json.data.grnNumber} created successfully! Inventory updated & GL posted.`, "success");
      setIsCreateOpen(false);
      fetchGRNs();
    } catch (err: any) {
      triggerToast(err.message || "GRN creation failed", "error");
    } finally {
      setSubmitLoading(false);
    }
  };

  // Cancel GRN Action
  const handleCancelGRN = async (grnId: string) => {
    if (!confirm("Are you sure you want to cancel this Goods Receipt Note?")) return;

    try {
      const res = await fetch(`/api/grn/${grnId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: "Cancelled from UI" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to cancel GRN");

      triggerToast("Goods Receipt Note cancelled", "success");
      fetchGRNs();
    } catch (err: any) {
      triggerToast(err.message || "Cancel failed", "error");
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (grnList.length === 0) return triggerToast("No GRN data to export", "info");

    const headers = ["GRN Number", "Receipt Date", "Supplier", "Warehouse", "PO Number", "Invoice Number", "Items", "Total Amount", "Status"];
    const rows = grnList.map((g) => [
      g.grnNumber,
      new Date(g.receiptDate).toLocaleDateString(),
      `"${g.supplier?.name || "N/A"}"`,
      `"${g.warehouse?.name || "N/A"}"`,
      g.purchaseOrder?.poNumber || "N/A",
      g.invoiceNumber || "N/A",
      g.items?.length || 0,
      g.totalAmount,
      g.status,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Goods_Receipt_Notes_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported Goods Receipt Notes to CSV", "success");
  };

  return (
    <SidebarLayout title="Goods Receipt Note (GRN)">
      <div className="bm-page">
        <PageHeader title="Goods Receipt (GRN)" subtitle="Stock received from suppliers" />
        <PurchaseModuleTabs />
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

        {/* Dashboard Widgets */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Goods Receipts</span>
              <p className="text-2xl font-black text-slate-900 mt-1">{summaryStats.total}</p>
            </div>
            <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
              <PackageCheck size={20} />
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Goods Received</span>
              <p className="text-2xl font-black text-emerald-950 mt-1">{summaryStats.received}</p>
            </div>
            <div className="p-3 bg-emerald-100 text-emerald-700 rounded-xl">
              <CheckCircle2 size={20} />
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-amber-200 bg-amber-50/20 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Partial Receipts</span>
              <p className="text-2xl font-black text-amber-950 mt-1">{summaryStats.partiallyReceived}</p>
            </div>
            <div className="p-3 bg-amber-100 text-amber-700 rounded-xl">
              <Boxes size={20} />
            </div>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center justify-between">
            <div>
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Goods Value</span>
              <p className="text-2xl font-black text-slate-900 mt-1">₹{summaryStats.totalValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
            </div>
            <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
              <DollarSign size={20} />
            </div>
          </div>
        </div>

        {/* Toolbar & Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search GRN #, Invoice #, Supplier..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Received">Received</option>
                <option value="Partially Received">Partially Received</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>

              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none max-w-[140px] truncate"
              >
                <option value="">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>

              <button
                onClick={fetchGRNs}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
                title="Refresh"
              >
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              </button>

              <button
                onClick={handleExportCSV}
                className="px-3 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1 hover:bg-slate-50"
              >
                <Download size={14} /> CSV
              </button>

              <button
                onClick={() => setIsCreateOpen(true)}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20"
              >
                <Plus size={15} /> New Goods Receipt
              </button>
            </div>

          </div>
        </div>

        {/* Data Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">GRN Number</th>
                  <th className="py-3.5 px-4">Receipt Date</th>
                  <th className="py-3.5 px-4">Supplier & Warehouse</th>
                  <th className="py-3.5 px-4">PO Reference</th>
                  <th className="py-3.5 px-4">Invoice #</th>
                  <th className="py-3.5 px-4 text-center">Items</th>
                  <th className="py-3.5 px-4 text-right">Total Amount</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Loading Goods Receipt Notes...
                    </td>
                  </tr>
                ) : grnList.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <PackageCheck size={32} className="mx-auto mb-2 opacity-30 text-blue-500" />
                      No Goods Receipt Notes found. Click "New Goods Receipt" to receive inventory from suppliers.
                    </td>
                  </tr>
                ) : (
                  grnList.map((grn) => (
                    <tr key={grn.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-black text-blue-600 font-mono hover:underline">
                        <Link href={`/purchases/grn/${grn.id}`}>
                          {grn.grnNumber}
                        </Link>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {new Date(grn.receiptDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{grn.supplier?.name}</div>
                        <div className="text-[10px] text-slate-400 font-normal">WH: {grn.warehouse?.name}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        {grn.purchaseOrder ? (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-cyan-50 text-cyan-800 border border-cyan-200">
                            {grn.purchaseOrder.poNumber}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">Direct Receipt</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-700">
                        {grn.invoiceNumber || "-"}
                      </td>
                      <td className="py-3.5 px-4 text-center font-bold text-slate-800">
                        {grn.items?.length || 0}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900">
                        ₹{Number(grn.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          grn.status === "Received" || grn.status === "Completed" ? "bg-emerald-100 text-emerald-800" :
                          grn.status === "Partially Received" ? "bg-amber-100 text-amber-800" :
                          grn.status === "Cancelled" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"
                        }`}>
                          {grn.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <Link
                            href={`/purchases/grn/${grn.id}`}
                            className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-slate-100 rounded-lg transition-all"
                            title="View GRN Details Page"
                          >
                            <Eye size={15} />
                          </Link>
                          {grn.status !== "Cancelled" && (
                            <button
                              onClick={() => handleCancelGRN(grn.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-all"
                              title="Cancel GRN"
                            >
                              <Ban size={15} />
                            </button>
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

        {/* Modal: New Goods Receipt Form */}
        {isCreateOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    <PackageCheck size={18} className="text-blue-600" /> Issue Goods Receipt Note (GRN)
                  </h3>
                  <p className="text-xs text-slate-400">Receive goods against Approved Purchase Order or Direct Supplier Receipt</p>
                </div>
                <button onClick={() => setIsCreateOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateGRN} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                
                {/* Linked Purchase Order Selector */}
                {approvedPOs.length > 0 && (
                  <div className="p-3.5 bg-cyan-50/60 rounded-2xl border border-cyan-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText size={16} className="text-cyan-600" />
                      <span className="font-bold text-cyan-950">Link Approved Purchase Order (Optional):</span>
                    </div>
                    <select
                      value={formData.purchaseOrderId}
                      onChange={(e) => handleSelectPO(e.target.value)}
                      className="bg-white border border-cyan-200 rounded-xl px-3 py-1.5 text-xs font-bold text-cyan-900 focus:outline-none"
                    >
                      <option value="">-- Select Approved PO --</option>
                      {approvedPOs.map((po) => (
                        <option key={po.id} value={po.id}>{po.poNumber} ({po.items.length} items)</option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Primary Fields */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Supplier *</label>
                    <select
                      required
                      value={formData.supplierId}
                      onChange={(e) => setFormData({ ...formData, supplierId: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none"
                    >
                      <option value="">Select Supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Target Warehouse *</label>
                    <select
                      required
                      value={formData.warehouseId}
                      onChange={(e) => setFormData({ ...formData, warehouseId: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-800 focus:outline-none"
                    >
                      <option value="">Select Warehouse</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Supplier Invoice #</label>
                    <input
                      type="text"
                      placeholder="INV-99201"
                      value={formData.invoiceNumber}
                      onChange={(e) => setFormData({ ...formData, invoiceNumber: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Invoice Date</label>
                    <input
                      type="date"
                      value={formData.invoiceDate}
                      onChange={(e) => setFormData({ ...formData, invoiceDate: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                    />
                  </div>
                </div>

                {/* Shipping / Vehicle Details */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Transporter / Logistics</label>
                    <input
                      type="text"
                      placeholder="BlueDart / VRL Logistics"
                      value={formData.transporterName}
                      onChange={(e) => setFormData({ ...formData, transporterName: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Vehicle / Lorry #</label>
                    <input
                      type="text"
                      placeholder="KA-01-EA-8829"
                      value={formData.vehicleNumber}
                      onChange={(e) => setFormData({ ...formData, vehicleNumber: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none"
                    />
                  </div>
                </div>

                {/* Items Grid */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-900 text-xs">Received Items Grid & Batch Information</h4>
                    <button
                      type="button"
                      onClick={addFormItem}
                      className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs flex items-center gap-1"
                    >
                      <Plus size={13} /> Add Product Row
                    </button>
                  </div>

                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[700px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                            <th className="py-2.5 px-3 min-w-[180px]">Product *</th>
                            <th className="py-2.5 px-2 text-center w-16">Recv Qty</th>
                            <th className="py-2.5 px-2 text-center w-16">Accepted</th>
                            <th className="py-2.5 px-2 text-center w-16">Rejected</th>
                            <th className="py-2.5 px-2 text-center w-16">Damaged</th>
                            <th className="py-2.5 px-2 text-right w-24">Price (₹)</th>
                            <th className="py-2.5 px-2 text-center w-16">GST %</th>
                            <th className="py-2.5 px-3 min-w-[120px]">Batch #</th>
                            <th className="py-2.5 px-3 min-w-[110px]">Expiry Date</th>
                            <th className="py-2.5 px-3 text-right w-24">Line Total</th>
                            <th className="py-2.5 px-2 text-center w-10"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-xs">
                          {formItems.map((item, idx) => {
                            const accepted = item.acceptedQty !== undefined ? item.acceptedQty : item.receivedQty;
                            const lineGross = accepted * (item.purchasePrice || 0);
                            const lineTax = (lineGross * (item.gstRate || 0)) / 100;
                            const lineTotal = lineGross + lineTax;

                            return (
                              <tr key={idx}>
                                <td className="py-2 px-3">
                                  <select
                                    required
                                    value={item.productId}
                                    onChange={(e) => {
                                      const p = products.find((pr) => pr.id === e.target.value);
                                      updateFormItem(idx, "productId", e.target.value);
                                      if (p) updateFormItem(idx, "purchasePrice", p.purchasePrice);
                                    }}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-slate-900 focus:outline-none"
                                  >
                                    <option value="">Select Product</option>
                                    {products.map((p) => (
                                      <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                                    ))}
                                  </select>
                                </td>

                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="number"
                                    min={1}
                                    value={item.receivedQty}
                                    onChange={(e) => updateFormItem(idx, "receivedQty", parseInt(e.target.value, 10) || 0)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-center text-blue-600 focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.acceptedQty}
                                    onChange={(e) => updateFormItem(idx, "acceptedQty", parseInt(e.target.value, 10) || 0)}
                                    className="w-full bg-emerald-50/50 border border-emerald-200 rounded-lg p-1.5 font-bold text-center text-emerald-800 focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.rejectedQty}
                                    onChange={(e) => updateFormItem(idx, "rejectedQty", parseInt(e.target.value, 10) || 0)}
                                    className="w-full bg-rose-50/50 border border-rose-200 rounded-lg p-1.5 font-bold text-center text-rose-800 focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.damagedQty}
                                    onChange={(e) => updateFormItem(idx, "damagedQty", parseInt(e.target.value, 10) || 0)}
                                    className="w-full bg-amber-50/50 border border-amber-200 rounded-lg p-1.5 font-bold text-center text-amber-800 focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-2 text-right">
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={item.purchasePrice}
                                    onChange={(e) => updateFormItem(idx, "purchasePrice", parseFloat(e.target.value) || 0)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-right text-slate-900 focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-2 text-center">
                                  <input
                                    type="number"
                                    min={0}
                                    value={item.gstRate}
                                    onChange={(e) => updateFormItem(idx, "gstRate", parseFloat(e.target.value) || 0)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-bold text-center focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-3">
                                  <input
                                    type="text"
                                    placeholder="BATCH-9902"
                                    value={item.batchNumber}
                                    onChange={(e) => updateFormItem(idx, "batchNumber", e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 font-mono text-[11px] focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-3">
                                  <input
                                    type="date"
                                    value={item.expiryDate}
                                    onChange={(e) => updateFormItem(idx, "expiryDate", e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-lg p-1.5 text-[11px] focus:outline-none"
                                  />
                                </td>

                                <td className="py-2 px-3 text-right font-black text-slate-900">
                                  ₹{lineTotal.toFixed(2)}
                                </td>

                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => removeFormItem(idx)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                                  >
                                    <X size={14} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Freight & Grand Total Summary */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Remarks / Quality Notes</label>
                    <textarea
                      rows={3}
                      placeholder="Goods received in good condition, seal intact..."
                      value={formData.remarks}
                      onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs focus:outline-none"
                    />
                  </div>

                  <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal (Accepted Items):</span>
                      <span className="font-bold">₹{formCalculatedTotals.subtotal.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>GST Tax Total:</span>
                      <span className="font-bold">₹{formCalculatedTotals.totalTax.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between items-center text-slate-600">
                      <span>Freight Charges:</span>
                      <input
                        type="number"
                        min={0}
                        value={formData.freightCharges}
                        onChange={(e) => setFormData({ ...formData, freightCharges: parseFloat(e.target.value) || 0 })}
                        className="w-24 bg-white border border-slate-200 rounded-lg px-2 py-0.5 text-right font-bold focus:outline-none"
                      />
                    </div>
                    <div className="border-t border-slate-200 pt-2 flex justify-between font-black text-slate-900 text-sm">
                      <span>Grand Total:</span>
                      <span className="text-blue-600">₹{formCalculatedTotals.grandTotal.toFixed(2)}</span>
                    </div>
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2 -mx-6 -mb-6 mt-4">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitLoading}
                    className="px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20"
                  >
                    {submitLoading && <RefreshCw size={14} className="animate-spin" />}
                    Confirm & Receive Goods
                  </button>
                </div>

              </form>
            </div>
          </div>
        )}

        {/* Modal: GRN Detail Inspection */}
        {isDetailOpen && selectedGRN && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    Goods Receipt Note {selectedGRN.grnNumber}
                  </h3>
                  <p className="text-xs text-slate-400">Received on {new Date(selectedGRN.receiptDate).toLocaleString()}</p>
                </div>
                <button onClick={() => setIsDetailOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Supplier</span>
                    <p className="font-bold text-slate-900">{selectedGRN.supplier?.name}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Target Warehouse</span>
                    <p className="font-bold text-slate-900">{selectedGRN.warehouse?.name}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Supplier Invoice #</span>
                    <p className="font-bold text-slate-900">{selectedGRN.invoiceNumber || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Total Amount</span>
                    <p className="font-black text-slate-900 text-sm">₹{Number(selectedGRN.totalAmount || 0).toFixed(2)}</p>
                  </div>
                </div>

                {/* Line Items Table */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-2 text-center">Ordered</th>
                        <th className="py-2.5 px-2 text-center">Received</th>
                        <th className="py-2.5 px-2 text-center">Accepted</th>
                        <th className="py-2.5 px-2 text-center">Damaged</th>
                        <th className="py-2.5 px-3 text-right">Price</th>
                        <th className="py-2.5 px-3 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedGRN.items?.map((item: any, idx: number) => (
                        <tr key={idx}>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{item.product?.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono">Batch: {item.batchNumber || "Default"}</div>
                          </td>
                          <td className="py-3 px-2 text-center font-bold text-slate-600">{item.orderedQty}</td>
                          <td className="py-3 px-2 text-center font-bold text-blue-600">{item.receivedQty}</td>
                          <td className="py-3 px-2 text-center font-bold text-emerald-600">{item.acceptedQty}</td>
                          <td className="py-3 px-2 text-center font-bold text-rose-600">{item.damagedQty}</td>
                          <td className="py-3 px-3 text-right">₹{Number(item.purchasePrice).toFixed(2)}</td>
                          <td className="py-3 px-3 text-right font-black text-slate-900">₹{Number(item.lineTotal || 0).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

              </div>

              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <button onClick={() => window.print()} className="px-3.5 py-2 bg-white border border-slate-200 font-bold rounded-xl text-xs flex items-center gap-1">
                  <Printer size={14} /> Print Document
                </button>

                <div className="flex items-center gap-2">
                  {selectedGRN.status === "Invoiced" || selectedGRN.invoiceNumber ? (
                    <span className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold rounded-xl text-xs flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Invoice Created ✓ ({selectedGRN.invoiceNumber})
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setInvoiceGRN(selectedGRN);
                        setSupplierInvoiceNum(selectedGRN.invoiceNumber || "");
                        setIsInvoiceModalOpen(true);
                      }}
                      disabled={!selectedGRN.items || selectedGRN.items.filter((i: any) => (i.receivedQty || 0) > 0).length === 0}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 disabled:opacity-50"
                    >
                      <FileText size={14} /> Create Supplier Invoice
                    </button>
                  )}
                  <button onClick={() => setIsDetailOpen(false)} className="px-4 py-2 bg-slate-900 text-white font-bold rounded-xl text-xs">
                    Close
                  </button>
                </div>
              </div>

            </div>
          </div>
        )}

        {/* Modal: Create Supplier Invoice from GRN */}
        {isInvoiceModalOpen && invoiceGRN && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200 font-sans">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    <Receipt className="text-emerald-600" size={18} /> Create Supplier Invoice — {invoiceGRN.grnNumber}
                  </h3>
                  <p className="text-xs text-slate-400">Pre-populated line items & quantities from GRN</p>
                </div>
                <button onClick={() => setIsInvoiceModalOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateInvoiceFromGRNSubmit} className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                
                {/* Read-only Auto-filled Metadata */}
                <div className="grid grid-cols-3 gap-3 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Supplier (Read-Only)</span>
                    <p className="font-bold text-slate-900 mt-0.5">{invoiceGRN.supplier?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Target Warehouse (Read-Only)</span>
                    <p className="font-bold text-slate-900 mt-0.5">{invoiceGRN.warehouse?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Source GRN Reference</span>
                    <p className="font-bold text-slate-900 mt-0.5">{invoiceGRN.grnNumber}</p>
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

                {/* Read-Only Line Items Table */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Received Goods Line Items</label>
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
                        {invoiceGRN.items?.filter((i: any) => (i.receivedQty || 0) > 0).map((item: any, idx: number) => {
                          const qty = Number(item.receivedQty || 0);
                          const price = Number(item.purchasePrice || item.product?.purchasePrice || 0);
                          const taxPct = Number(item.taxPercent || item.product?.gstRate || 0);
                          const lineTaxable = qty * price;
                          const lineTax = (lineTaxable * taxPct) / 100;
                          const lineTotal = lineTaxable + lineTax;

                          return (
                            <tr key={idx}>
                              <td className="py-2.5 px-3 font-bold text-slate-900">{item.product?.name || item.productName || "Product"}</td>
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

                {/* Calculated Financial Summary */}
                {(() => {
                  const activeItems = invoiceGRN.items?.filter((i: any) => (i.receivedQty || 0) > 0) || [];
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
                  const freight = Number(invoiceGRN.freightCharges || 0);
                  const other = Number(invoiceGRN.otherCharges || 0);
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
                    className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 disabled:opacity-50"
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
