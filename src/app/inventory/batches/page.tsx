"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  Layers,
  Plus,
  Search,
  Download,
  RefreshCw,
  Eye,
  Edit2,
  Calendar,
  Clock,
  AlertTriangle,
  PackageX,
  Boxes,
  Truck,
  ArrowLeftRight,
  SlidersHorizontal,
  ShieldAlert,
  ShieldCheck,
  CheckCircle2,
  X,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Hash,
  Barcode,
  Building2,
  Info,
  DollarSign,
  AlertCircle,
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

interface InventoryBatchItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  supplierId?: string;
  supplierName: string;
  batchNumber: string;
  lotNumber: string;
  serialNumber: string;
  manufacturingDate?: string;
  expiryDate?: string;
  receivedDate: string;
  quantityReceived: number;
  quantityAvailable: number;
  quantityReserved: number;
  quantitySold: number;
  quantityDamaged: number;
  quantityReturned: number;
  unitCost: number;
  sellingPrice: number;
  status: string;
  isRecalled: boolean;
  recallReason?: string;
  notes: string;
  batchValue: number;
}

interface ExpiryMetrics {
  totalBatchCount: number;
  totalSerialCount: number;
  recalledCount: number;
  expiredCount: number;
  expiringTodayCount: number;
  expiring7DaysCount: number;
  expiring30DaysCount: number;
  totalBatchValue: number;
}

export default function BatchesManagementPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <BatchesManagementContent />
    </PermissionGuard>
  );
}

function BatchesManagementContent() {
  const [metrics, setMetrics] = useState<ExpiryMetrics>({
    totalBatchCount: 0,
    totalSerialCount: 0,
    recalledCount: 0,
    expiredCount: 0,
    expiringTodayCount: 0,
    expiring7DaysCount: 0,
    expiring30DaysCount: 0,
    totalBatchValue: 0,
  });

  const [batches, setBatches] = useState<InventoryBatchItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dropdown Options
  const [products, setProducts] = useState<{ id: string; name: string; sku: string; price: number; cost: number }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [filterWarehouse, setFilterWarehouse] = useState("All");
  const [filterSupplier, setFilterSupplier] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterExpiry, setFilterExpiry] = useState("All");
  const [filterRecall, setFilterRecall] = useState("All");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"createBatch" | "recallBatch" | "transferBatch" | "adjustBatch" | "detail" | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<InventoryBatchItem | null>(null);

  // Create Form State
  const [formProductId, setFormProductId] = useState("");
  const [formWarehouseId, setFormWarehouseId] = useState("");
  const [formBatchNumber, setFormBatchNumber] = useState("");
  const [formLotNumber, setFormLotNumber] = useState("");
  const [formSerialNumber, setFormSerialNumber] = useState("");
  const [formMfgDate, setFormMfgDate] = useState("");
  const [formExpDate, setFormExpDate] = useState("");
  const [formSupplierId, setFormSupplierId] = useState("");
  const [formQuantity, setFormQuantity] = useState("100");
  const [formUnitCost, setFormUnitCost] = useState("0");
  const [formSellingPrice, setFormSellingPrice] = useState("0");
  const [formNotes, setFormNotes] = useState("");

  // Recall Form State
  const [recallBatchNumInput, setRecallBatchNumInput] = useState("");
  const [recallReasonInput, setRecallReasonInput] = useState("");

  // Transfer Form State
  const [transferDestWhId, setTransferDestWhId] = useState("");
  const [transferQtyInput, setTransferQtyInput] = useState("10");

  // Adjustment Form State
  const [adjustQtyInput, setAdjustQtyInput] = useState("-1");
  const [adjustReasonCode, setAdjustReasonCode] = useState<"Damage" | "Lost" | "Expired" | "Theft" | "Correction" | "Write-off">("Damage");
  const [adjustRemarksInput, setAdjustRemarksInput] = useState("");

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const currencySymbol = getCurrencySymbol();

  const fetchBatchesData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterWarehouse !== "All") params.append("warehouseId", filterWarehouse);
      if (filterSupplier !== "All") params.append("supplierId", filterSupplier);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (filterExpiry !== "All") params.append("expiryFilter", filterExpiry);
      if (filterRecall === "recalled") params.append("recalled", "true");

      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const [batchRes, expRes] = await Promise.all([
        fetch(`/api/batches?${params}`),
        fetch("/api/batches/expiry"),
      ]);

      if (!batchRes.ok) {
        if (batchRes.status === 403) throw new Error("Access Denied: You do not have permission to view inventory batches.");
        throw new Error(`Failed to fetch inventory batches (HTTP ${batchRes.status})`);
      }

      const bData = await batchRes.json();
      setBatches(bData.batches || []);
      setTotalCount(bData.total || 0);

      if (expRes.ok) {
        const mData = await expRes.json();
        setMetrics(mData);
      }
    } catch (err: any) {
      console.error("Fetch Batches Error:", err);
      setError(err?.message || "Failed to load inventory batches");
    } finally {
      setLoading(false);
    }
  }, [searchQuery, filterWarehouse, filterSupplier, filterStatus, filterExpiry, filterRecall, currentPage, pageSize]);

  useEffect(() => {
    fetchBatchesData();
  }, [fetchBatchesData]);

  // Load Dropdowns
  useEffect(() => {
    async function loadOptions() {
      try {
        const [prodRes, whRes, supRes] = await Promise.all([
          fetch("/api/products?limit=1000"),
          fetch("/api/warehouses"),
          fetch("/api/suppliers"),
        ]);
        if (prodRes.ok) {
          const pData = await prodRes.json();
          const pList = Array.isArray(pData) ? pData : pData.products || [];
          setProducts(pList.map((p: any) => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            price: Number(p.sellingPrice),
            cost: Number(p.purchasePrice),
          })));
          if (pList.length > 0 && !formProductId) {
            setFormProductId(pList[0].id);
            setFormUnitCost(String(pList[0].purchasePrice));
            setFormSellingPrice(String(pList[0].sellingPrice));
          }
        }
        if (whRes.ok) {
          const wData = await whRes.json();
          const wList = Array.isArray(wData) ? wData : wData.warehouses || [];
          setWarehouses(wList);
          if (wList.length > 0 && !formWarehouseId) setFormWarehouseId(wList[0].id);
        }
        if (supRes.ok) {
          const sData = await supRes.json();
          setSuppliers(Array.isArray(sData) ? sData : sData.suppliers || []);
        }
      } catch (err) {
        console.error("Failed to load batch form dropdown options", err);
      }
    }
    loadOptions();
  }, []);

  const getStatusBadge = (status: string, isRecalled: boolean) => {
    if (isRecalled) return "bg-rose-950 text-white font-black animate-pulse";
    switch (status) {
      case "Active":
        return "bg-emerald-100 text-emerald-800 border-emerald-300 font-extrabold";
      case "Near Expiry":
        return "bg-amber-100 text-amber-900 border-amber-300 font-extrabold";
      case "Expired":
        return "bg-rose-600 text-white font-black";
      case "Damaged":
        return "bg-rose-100 text-rose-800 border-rose-300 font-bold";
      case "Sold Out":
        return "bg-slate-200 text-slate-600 font-semibold";
      case "Recalled":
        return "bg-rose-950 text-white font-black";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200 font-medium";
    }
  };

  const resetCreateForm = () => {
    setFormBatchNumber(`BAT-${Date.now().toString().slice(-6)}`);
    setFormLotNumber("");
    setFormSerialNumber("");
    setFormMfgDate("");
    setFormExpDate("");
    setFormQuantity("100");
    setFormNotes("");
  };

  const handleOpenCreate = () => {
    resetCreateForm();
    setActiveModal("createBatch");
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formProductId) return triggerToast("Product is required", "error");
    if (!formWarehouseId) return triggerToast("Warehouse is required", "error");
    if (!formBatchNumber.trim()) return triggerToast("Batch Number is required", "error");

    const qty = parseInt(formQuantity, 10);
    if (isNaN(qty) || qty <= 0) return triggerToast("Quantity must be greater than zero", "error");

    try {
      const res = await fetch("/api/batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: formProductId,
          warehouseId: formWarehouseId,
          batchNumber: formBatchNumber.trim(),
          lotNumber: formLotNumber.trim() || undefined,
          serialNumber: formSerialNumber.trim() || undefined,
          manufacturingDate: formMfgDate || undefined,
          expiryDate: formExpDate || undefined,
          supplierId: formSupplierId || undefined,
          quantityReceived: qty,
          unitCost: parseFloat(formUnitCost) || 0,
          sellingPrice: parseFloat(formSellingPrice) || 0,
          notes: formNotes.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create batch");
      }

      triggerToast("New Inventory Batch created successfully!", "success");
      setActiveModal(null);
      fetchBatchesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleRecallSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recallBatchNumInput.trim()) return triggerToast("Batch Number is required for recall", "error");
    if (!recallReasonInput.trim()) return triggerToast("Recall reason is required", "error");

    try {
      const res = await fetch("/api/batches/recall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchNumber: recallBatchNumInput.trim(),
          reason: recallReasonInput.trim(),
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to execute product recall");
      }

      const data = await res.json();
      triggerToast(data.message, "success");
      setActiveModal(null);
      setRecallBatchNumInput("");
      setRecallReasonInput("");
      fetchBatchesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    if (!transferDestWhId) return triggerToast("Destination warehouse is required", "error");
    const tQty = parseInt(transferQtyInput, 10);
    if (isNaN(tQty) || tQty <= 0) return triggerToast("Transfer quantity must be greater than zero", "error");

    try {
      const res = await fetch("/api/batches/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: selectedBatch.id,
          destinationWarehouseId: transferDestWhId,
          quantity: tQty,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to transfer batch");
      }

      triggerToast(`Batch #${selectedBatch.batchNumber} transferred successfully!`, "success");
      setActiveModal(null);
      fetchBatchesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatch) return;
    const aQty = parseInt(adjustQtyInput, 10);
    if (isNaN(aQty) || aQty === 0) return triggerToast("Valid non-zero adjustment quantity is required", "error");

    try {
      const res = await fetch("/api/batches/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId: selectedBatch.id,
          adjustmentQuantity: aQty,
          reasonCode: adjustReasonCode,
          remarks: adjustRemarksInput.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to adjust batch");
      }

      triggerToast(`Batch #${selectedBatch.batchNumber} adjusted successfully!`, "success");
      setActiveModal(null);
      fetchBatchesData();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  const handleExportCsv = (type: string) => {
    window.open(`/api/batches/reports?type=${type}&format=csv`, "_blank");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Batch, Lot & Expiry Management</>} subtitle="Full ERP batch control, serial number tracking, FEFO/FIFO billing allocation, and product recalls.">
          <button
              onClick={fetchBatchesData}
              disabled={loading}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin text-emerald-500" : ""} />
              <span>Refresh</span>
            </button><button
              onClick={() => handleExportCsv("fefo")}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border border-slate-200 transition-colors cursor-pointer"
            >
              <Download size={14} />
              <span>Export FEFO</span>
            </button><CanDo permission="inventory.edit">
              <button
                onClick={() => setActiveModal("recallBatch")}
                className="px-3.5 py-2 bg-rose-900 hover:bg-rose-950 text-white rounded-xl text-xs font-black flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <ShieldAlert size={15} />
                <span>Product Recall</span>
              </button>
            </CanDo><CanDo permission="inventory.create">
              <button
                onClick={handleOpenCreate}
                className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center gap-2 transition-all shadow-md shadow-violet-600/20 cursor-pointer"
              >
                <Plus size={16} />
                <span>Create / Receive Batch</span>
              </button>
            </CanDo>
        </PageHeader>
        <div className="bm-page-body">
        
        {/* Toast Notification */}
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


        {/* Dashboard Overview Widgets */}
        <div className="bm-cards grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {/* Total Batches */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">Total Batches</span>
            <div className="text-xl font-black text-slate-900 font-mono">{metrics.totalBatchCount}</div>
            <p className="text-[9px] text-slate-500 font-semibold">Active Inventory</p>
          </div>

          {/* Expiring Soon */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-amber-700 text-[10px] font-black uppercase tracking-wider">
              <span>Near Expiry</span>
              <Clock size={14} />
            </div>
            <div className="text-xl font-black text-amber-950 font-mono">{metrics.expiring30DaysCount}</div>
            <p className="text-[9px] text-amber-700/80 font-bold">Within 30 Days</p>
          </div>

          {/* Expired Products */}
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-rose-700 text-[10px] font-black uppercase tracking-wider">
              <span>Expired</span>
              <AlertTriangle size={14} />
            </div>
            <div className="text-xl font-black text-rose-950 font-mono">{metrics.expiredCount}</div>
            <p className="text-[9px] text-rose-700/80 font-bold">Past Expiry Date</p>
          </div>

          {/* Recalled */}
          <div className="bg-rose-950 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <div className="flex items-center justify-between text-rose-300 text-[10px] font-black uppercase tracking-wider">
              <span>Recalled</span>
              <ShieldAlert size={14} />
            </div>
            <div className="text-xl font-black text-white font-mono">{metrics.recalledCount}</div>
            <p className="text-[9px] text-rose-200 font-bold">Sales Suspended</p>
          </div>

          {/* Serial Number Count */}
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-blue-700 tracking-wider">Serial Numbers</span>
            <div className="text-xl font-black text-blue-950 font-mono">{metrics.totalSerialCount}</div>
            <p className="text-[9px] text-blue-700/80 font-bold">Unique Serial Units</p>
          </div>

          {/* Batch Value */}
          <div className="col-span-2 bg-emerald-950 text-white rounded-2xl p-4 space-y-1 shadow-2xs">
            <span className="block text-[10px] font-black uppercase text-emerald-300 tracking-wider">Total Batch Valuation</span>
            <div className="text-xl font-black text-emerald-400 font-mono">{currencySymbol}{metrics.totalBatchValue.toFixed(2)}</div>
            <p className="text-[9px] text-emerald-200/80 font-semibold">Cost Valuation of Active Batches</p>
          </div>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-800 flex items-start gap-4 shadow-2xs animate-in fade-in">
            <AlertCircle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-extrabold text-sm text-rose-900">Batch Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchBatchesData}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-2xs transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Filter Controls */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
            {/* Search */}
            <div className="relative md:col-span-2">
              <Search className="absolute left-3 top-3 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search Batch #, Lot #, Serial #, Product, SKU..."
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Warehouse Filter */}
            <select
              value={filterWarehouse}
              onChange={(e) => { setFilterWarehouse(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>

            {/* Supplier Filter */}
            <select
              value={filterSupplier}
              onChange={(e) => { setFilterSupplier(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Suppliers</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>

            {/* Expiry Quick Filter */}
            <select
              value={filterExpiry}
              onChange={(e) => { setFilterExpiry(e.target.value); setCurrentPage(1); }}
              className="py-2.5 px-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
            >
              <option value="All">All Expiry Dates</option>
              <option value="expiring_30_days">Near Expiry (Within 30 Days)</option>
              <option value="expiring_7_days">Expiring in 7 Days</option>
              <option value="expiring_today">Expiring Today</option>
              <option value="expired">Expired Products</option>
            </select>
          </div>
        </div>

        {/* Loading Skeletons */}
        {loading && batches.length === 0 && (
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 bg-slate-100 rounded-xl animate-pulse" />
            ))}
          </div>
        )}

        {/* Batches Table */}
        {!loading && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                    <th className="py-3.5 px-4">Batch & Lot #</th>
                    <th className="py-3.5 px-4">Product & SKU</th>
                    <th className="py-3.5 px-4">Warehouse & Supplier</th>
                    <th className="py-3.5 px-4 text-center">Available Stock</th>
                    <th className="py-3.5 px-4 text-center font-mono">Mfg / Expiry Date</th>
                    <th className="py-3.5 px-4 text-right">Unit Cost</th>
                    <th className="py-3.5 px-4 text-right">Total Batch Value</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {batches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Batch # & Lot # */}
                      <td className="py-3 px-4">
                        <div className="font-mono font-black text-slate-900 text-xs">{b.batchNumber}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          Lot: {b.lotNumber} {b.serialNumber !== "—" ? `| Serial: ${b.serialNumber}` : ""}
                        </div>
                      </td>

                      {/* Product Name */}
                      <td className="py-3 px-4">
                        <div className="font-extrabold text-slate-900 text-xs">{b.productName}</div>
                        <div className="font-mono text-[10px] text-slate-400">SKU: {b.sku}</div>
                      </td>

                      {/* Warehouse & Supplier */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 text-[11px]">{b.warehouseName}</div>
                        <div className="text-[10px] text-slate-400 font-semibold">{b.supplierName}</div>
                      </td>

                      {/* Available Stock */}
                      <td className="py-3 px-4 text-center">
                        <span className={`font-mono font-black text-xs px-2.5 py-1 rounded-lg ${
                          b.quantityAvailable === 0 ? "bg-slate-100 text-slate-500" :
                          "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        }`}>
                          {b.quantityAvailable} {b.unit}
                        </span>
                      </td>

                      {/* Mfg / Expiry Date */}
                      <td className="py-3 px-4 text-center font-mono text-[11px]">
                        <div className="text-slate-400 text-[10px]">Mfg: {b.manufacturingDate || "—"}</div>
                        <div className={`font-bold ${b.status === "Expired" ? "text-rose-600" : b.status === "Near Expiry" ? "text-amber-600" : "text-slate-800"}`}>
                          Exp: {b.expiryDate || "—"}
                        </div>
                      </td>

                      {/* Unit Cost */}
                      <td className="py-3 px-4 text-right font-mono text-slate-600">
                        {currencySymbol}{b.unitCost.toFixed(2)}
                      </td>

                      {/* Total Value */}
                      <td className="py-3 px-4 text-right font-mono font-bold text-slate-900">
                        {currencySymbol}{b.batchValue.toFixed(2)}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full border ${getStatusBadge(b.status, b.isRecalled)}`}>
                          {b.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => { setSelectedBatch(b); setActiveModal("detail"); }}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="View Batch Details"
                          >
                            <Eye size={15} />
                          </button>

                          <button
                            onClick={() => { setSelectedBatch(b); setTransferQtyInput(String(b.quantityAvailable)); setActiveModal("transferBatch"); }}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="Transfer Batch"
                          >
                            <ArrowLeftRight size={15} />
                          </button>

                          <button
                            onClick={() => { setSelectedBatch(b); setAdjustQtyInput("-1"); setActiveModal("adjustBatch"); }}
                            className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                            title="Adjust Batch"
                          >
                            <SlidersHorizontal size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}

                  {batches.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <Layers size={36} className="mx-auto mb-2 text-slate-300" />
                        <p className="text-xs font-semibold">No inventory batch records match the selected criteria.</p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-slate-50 border-t border-slate-200 text-xs font-semibold text-slate-600">
              <span>Showing {batches.length} of {totalCount} total batches</span>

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
                  disabled={batches.length < pageSize}
                  className="px-3 py-1 bg-white border border-slate-200 rounded-lg disabled:opacity-40 flex items-center gap-1 cursor-pointer"
                >
                  Next <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── CREATE / RECEIVE BATCH MODAL ─────────────────────────────────── */}
        {activeModal === "createBatch" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Layers size={20} className="text-emerald-600" />
                  <span>Create / Receive Inventory Batch</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Product */}
                  <div className="col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Product *</label>
                    <select
                      value={formProductId}
                      onChange={(e) => {
                        const pid = e.target.value;
                        setFormProductId(pid);
                        const found = products.find((p) => p.id === pid);
                        if (found) {
                          setFormUnitCost(String(found.cost));
                          setFormSellingPrice(String(found.price));
                        }
                      }}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>{p.name} (SKU: {p.sku})</option>
                      ))}
                    </select>
                  </div>

                  {/* Warehouse */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Warehouse *</label>
                    <select
                      value={formWarehouseId}
                      onChange={(e) => setFormWarehouseId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Supplier */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Supplier</label>
                    <select
                      value={formSupplierId}
                      onChange={(e) => setFormSupplierId(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      <option value="">Unassigned Supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Batch Number */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Batch Number *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. BAT-202607-001"
                      value={formBatchNumber}
                      onChange={(e) => setFormBatchNumber(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Lot Number */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Lot Number (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. LOT-99812"
                      value={formLotNumber}
                      onChange={(e) => setFormLotNumber(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Serial Number */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Serial Number (Optional)</label>
                    <input
                      type="text"
                      placeholder="Unique Serial #"
                      value={formSerialNumber}
                      onChange={(e) => setFormSerialNumber(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Quantity */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Quantity Received *</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={formQuantity}
                      onChange={(e) => setFormQuantity(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Mfg Date */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Manufacturing Date</label>
                    <input
                      type="date"
                      value={formMfgDate}
                      onChange={(e) => setFormMfgDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Expiry Date */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Expiry Date</label>
                    <input
                      type="date"
                      value={formExpDate}
                      onChange={(e) => setFormExpDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer"
                  >
                    Save & Receive Batch
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── PRODUCT RECALL MODAL ─────────────────────────────────────────── */}
        {activeModal === "recallBatch" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-rose-900 text-base flex items-center gap-2">
                  <ShieldAlert size={20} className="text-rose-600" />
                  <span>Execute Product Batch Recall</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 text-xs text-rose-900 space-y-1">
                <p className="font-extrabold flex items-center gap-1">
                  <AlertTriangle size={14} className="text-rose-600" />
                  <span>Critical Warning</span>
                </p>
                <p className="text-[11px] leading-relaxed">
                  Recalling a batch will immediately suspend sales across POS billing and warehouse transfers for all units in this batch.
                </p>
              </div>

              <form onSubmit={handleRecallSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Batch Number to Recall *</label>
                  <input
                    type="text"
                    required
                    placeholder="Enter exact Batch #"
                    value={recallBatchNumInput}
                    onChange={(e) => setRecallBatchNumInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Recall Reason *</label>
                  <textarea
                    required
                    rows={2}
                    placeholder="Provide official recall reason (e.g. Manufacturer Defect, Contamination, Contaminated Packaging)"
                    value={recallReasonInput}
                    onChange={(e) => setRecallReasonInput(e.target.value)}
                    className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-rose-900 hover:bg-rose-950 text-white text-xs font-black rounded-xl shadow-md cursor-pointer">
                    Execute Recall Immediately
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── BATCH TRANSFER MODAL ─────────────────────────────────────────── */}
        {activeModal === "transferBatch" && selectedBatch && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-black text-slate-900 text-base">Transfer Batch to Warehouse</h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleTransferSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase">Batch Number</label>
                  <input type="text" disabled value={`${selectedBatch.batchNumber} (${selectedBatch.productName})`} className="w-full px-3 py-2 bg-slate-100 border rounded-xl font-mono font-bold" />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase">Destination Warehouse *</label>
                  <select
                    value={transferDestWhId}
                    onChange={(e) => setTransferDestWhId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-slate-50 border rounded-xl font-semibold cursor-pointer"
                  >
                    <option value="">Select Target Warehouse</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase">Transfer Quantity *</label>
                  <input
                    type="number"
                    min="1"
                    max={selectedBatch.quantityAvailable}
                    value={transferQtyInput}
                    onChange={(e) => setTransferQtyInput(e.target.value)}
                    className="w-full px-3 py-2 bg-white border rounded-xl font-mono font-bold"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <button type="button" onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl">
                    Cancel
                  </button>
                  <button type="submit" className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-black rounded-xl shadow-md cursor-pointer">
                    Confirm Batch Transfer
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
