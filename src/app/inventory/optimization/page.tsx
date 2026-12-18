"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  Boxes,
  Search,
  Plus,
  RefreshCw,
  Download,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  TrendingUp,
  DollarSign,
  Warehouse,
  ShieldAlert,
  Sliders,
  RotateCcw,
  SlidersHorizontal,
  Package,
  Layers,
  Sparkles,
  X,
  Lock,
  Unlock,
  Building2
} from "lucide-react";

export default function InventoryOptimizationPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <InventoryOptimizationContent />
    </PermissionGuard>
  );
}

function InventoryOptimizationContent() {
  // Tabs
  const [activeTab, setActiveTab] = useState<"valuation" | "batches" | "adjustments" | "reorder">("valuation");

  // Data States
  const [valuationData, setValuationData] = useState<any>({ totalValuation: 0, totalQuantity: 0, items: [] });
  const [batchesData, setBatchesData] = useState<any[]>([]);
  const [expiryData, setExpiryData] = useState<any>({ expiredCount: 0, nearExpiryCount: 0, expiredBatches: [], nearExpiryBatches: [] });
  const [reorderData, setReorderData] = useState<any>({ reorderCount: 0, suggestions: [] });
  const [loading, setLoading] = useState(true);

  // Metadata
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; sku: string }[]>([]);

  // Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");

  // Modal States
  const [isAdjOpen, setIsAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    productId: "",
    warehouseId: "",
    adjustmentType: "Increase" as "Increase" | "Decrease" | "Stock Count" | "Damage" | "Expiry" | "Manual Correction",
    quantity: 10,
    batchId: "",
    reason: "",
    remarks: "",
  });
  const [adjLoading, setAdjLoading] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Fetch Valuation & Reorder
  const fetchValuationAndReorder = async () => {
    setLoading(true);
    try {
      const [reorderRes, batchRes, expiryRes] = await Promise.all([
        fetch("/api/inventory/reorder"),
        fetch("/api/inventory/batches"),
        fetch("/api/inventory/batches?view=expiry"),
      ]);

      if (reorderRes.ok) setReorderData(await reorderRes.json());
      if (batchRes.ok) {
        const b = await batchRes.json();
        setBatchesData(b.data || []);
      }
      if (expiryRes.ok) setExpiryData(await expiryRes.json());

      // Fetch valuation items
      const valRes = await fetch(`/api/inventory?warehouse=${warehouseFilter || "All"}&search=${searchQuery}`);
      if (valRes.ok) {
        const items = await valRes.json();
        const totalVal = Array.isArray(items) ? items.reduce((s: number, i: any) => s + (i.totalStock * i.purchasePrice), 0) : 0;
        const totalQty = Array.isArray(items) ? items.reduce((s: number, i: any) => s + i.totalStock, 0) : 0;
        setValuationData({ totalValuation: totalVal, totalQuantity: totalQty, items: Array.isArray(items) ? items : [] });
      }
    } catch (err: any) {
      console.error("Fetch inventory optimization data error:", err);
    } finally {
      setLoading(false);
    }
  };

  // Load Metadata
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [whRes, prodRes] = await Promise.all([fetch("/api/warehouses"), fetch("/api/products")]);
        if (whRes.ok) {
          const whs = await whRes.json();
          setWarehouses(whs.map((w: any) => ({ id: w.id, name: w.name })));
        }
        if (prodRes.ok) {
          const prods = await prodRes.json();
          setProducts((prods.products || prods).map((p: any) => ({ id: p.id, name: p.name, sku: p.sku })));
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  useEffect(() => {
    fetchValuationAndReorder();
  }, [activeTab, warehouseFilter, searchQuery]);

  // Handle Adjustment Submit
  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjForm.productId) return triggerToast("Select a Product", "error");
    if (!adjForm.warehouseId) return triggerToast("Select a Warehouse", "error");
    if (!adjForm.reason.trim()) return triggerToast("Reason is required", "error");

    setAdjLoading(true);
    try {
      const res = await fetch("/api/inventory/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(adjForm),
      });

      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Adjustment failed");

      triggerToast(`Inventory ${adjForm.adjustmentType} processed successfully! Stock movement & GL posted.`, "success");
      setIsAdjOpen(false);
      fetchValuationAndReorder();
    } catch (err: any) {
      triggerToast(err.message || "Adjustment failed", "error");
    } finally {
      setAdjLoading(false);
    }
  };

  // Recalculate Balances
  const handleRecalculate = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/inventory/recalculate", { method: "POST" });
      const json = await res.json();
      triggerToast(json.message || "Inventory balances recalculated!", "success");
      fetchValuationAndReorder();
    } catch (err: any) {
      triggerToast("Recalculation failed", "error");
    } finally {
      setLoading(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    let headers: string[] = [];
    let rows: any[] = [];

    if (activeTab === "valuation") {
      headers = ["Product Name", "SKU", "Category", "Current Stock", "Min Stock", "Purchase Price", "Total Value"];
      rows = valuationData.items.map((i: any) => [
        `"${i.name}"`,
        i.sku,
        `"${i.category}"`,
        i.totalStock,
        i.minStock,
        i.purchasePrice,
        (i.totalStock * i.purchasePrice).toFixed(2),
      ]);
    } else if (activeTab === "batches") {
      headers = ["Batch Number", "Product", "Warehouse", "Received Qty", "Available Qty", "Unit Cost", "Expiry Date", "Status"];
      rows = batchesData.map((b: any) => [
        b.batchNumber,
        `"${b.product?.name || "N/A"}"`,
        `"${b.warehouse?.name || "N/A"}"`,
        b.quantityReceived,
        b.quantityAvailable,
        b.unitCost,
        b.expiryDate ? new Date(b.expiryDate).toLocaleDateString() : "N/A",
        b.status,
      ]);
    }

    if (rows.length === 0) return triggerToast("No data to export", "info");

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Inventory_Optimization_${activeTab}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported to CSV", "success");
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Inventory Optimization" subtitle="Stock valuation, reorder needs and expiry watch." />
        <div className="bm-page-body font-sans">
        
        {/* Toast */}
        {toast && (
          <div className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-2xl border text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200 ${
            toast.type === "error" ? "bg-rose-950 text-rose-100 border-rose-800" :
            toast.type === "info" ? "bg-blue-950 text-blue-100 border-blue-800" : "bg-emerald-950 text-emerald-100 border-emerald-800"
          }`}>
            <span>{toast.message}</span>
          </div>
        )}

        {/* Dashboard Widgets */}
        <div className="bm-cards grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Inventory Valuation</span>
              <DollarSign size={16} className="text-purple-500" />
            </div>
            <p className="text-xl font-black text-slate-900 mt-2">
              ₹{Number(valuationData.totalValuation || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-blue-200 bg-blue-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">Current Stock Qty</span>
              <Boxes size={16} className="text-blue-500" />
            </div>
            <p className="text-2xl font-black text-blue-950 mt-2">{valuationData.totalQuantity || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Reorder Required</span>
              <AlertTriangle size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-amber-950 mt-2">{reorderData.reorderCount || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-rose-200 bg-rose-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Expired Batches</span>
              <ShieldAlert size={16} className="text-rose-500" />
            </div>
            <p className="text-2xl font-black text-rose-950 mt-2">{expiryData.expiredCount || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">Near Expiry (&lt;30d)</span>
              <Clock size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-amber-950 mt-2">{expiryData.nearExpiryCount || 0}</p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Active Batches</span>
              <CheckCircle2 size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-emerald-950 mt-2">{batchesData.length}</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab("valuation")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === "valuation"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <Warehouse size={14} /> Warehouse Stock Valuation
            </button>

            <button
              onClick={() => setActiveTab("batches")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === "batches"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <Layers size={14} /> FEFO / FIFO Batches ({batchesData.length})
            </button>

            <button
              onClick={() => setActiveTab("reorder")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
                activeTab === "reorder"
                  ? "bg-blue-600 text-white shadow-md shadow-blue-600/20"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
              }`}
            >
              <TrendingUp size={14} /> Automated Reorder Engine
            </button>
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleRecalculate}
              className="px-3 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
              title="Recalculate all stock balances"
            >
              <RotateCcw size={14} /> Recalculate Balances
            </button>

            <button
              onClick={() => setIsAdjOpen(true)}
              className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-purple-600/20"
            >
              <SlidersHorizontal size={14} /> Stock Adjustment
            </button>

            <button
              onClick={handleExportCSV}
              className="px-3 py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 hover:bg-slate-50"
            >
              <Download size={14} /> Export CSV
            </button>
          </div>
        </div>

        {/* Tab 1: Valuation Table */}
        {activeTab === "valuation" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Product Name</th>
                    <th className="py-3.5 px-4">SKU</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4 text-center">Min Stock</th>
                    <th className="py-3.5 px-4 text-center">Current Stock</th>
                    <th className="py-3.5 px-4 text-right">Purchase Price (₹)</th>
                    <th className="py-3.5 px-4 text-right">Total Valuation (₹)</th>
                    <th className="py-3.5 px-4 text-center">Stock Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                        Calculating Warehouse Inventory Valuation...
                      </td>
                    </tr>
                  ) : valuationData.items?.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        No inventory items found.
                      </td>
                    </tr>
                  ) : (
                    valuationData.items?.map((item: any) => (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-slate-900">{item.name}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-500">{item.sku}</td>
                        <td className="py-3.5 px-4 text-slate-600">{item.category}</td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-500">{item.minStock}</td>
                        <td className="py-3.5 px-4 text-center font-black text-blue-600">{item.totalStock}</td>
                        <td className="py-3.5 px-4 text-right">₹{item.purchasePrice.toFixed(2)}</td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900">
                          ₹{(item.totalStock * item.purchasePrice).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.totalStock <= 0 ? "bg-rose-100 text-rose-800" :
                            item.totalStock <= item.minStock ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                          }`}>
                            {item.totalStock <= 0 ? "Out of Stock" : item.totalStock <= item.minStock ? "Low Stock" : "In Stock"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 2: FEFO / FIFO Batches List */}
        {activeTab === "batches" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Batch Number</th>
                    <th className="py-3.5 px-4">Product</th>
                    <th className="py-3.5 px-4">Warehouse</th>
                    <th className="py-3.5 px-4 text-center">Available Qty</th>
                    <th className="py-3.5 px-4 text-center">Reserved Qty</th>
                    <th className="py-3.5 px-4 text-right">Unit Cost</th>
                    <th className="py-3.5 px-4">Expiry Date</th>
                    <th className="py-3.5 px-4 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                  {loading ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                        Loading Inventory Batches...
                      </td>
                    </tr>
                  ) : batchesData.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        No inventory batches found. Receive goods via GRN to automatically create batches.
                      </td>
                    </tr>
                  ) : (
                    batchesData.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-blue-600">{b.batchNumber}</td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{b.product?.name}</td>
                        <td className="py-3.5 px-4 text-slate-600">{b.warehouse?.name}</td>
                        <td className="py-3.5 px-4 text-center font-black text-emerald-600">{b.quantityAvailable}</td>
                        <td className="py-3.5 px-4 text-center font-bold text-amber-600">{b.quantityReserved || 0}</td>
                        <td className="py-3.5 px-4 text-right">₹{Number(b.unitCost || 0).toFixed(2)}</td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "No Expiry"}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            b.status === "Active" ? "bg-emerald-100 text-emerald-800" :
                            b.status === "Expired" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-700"
                          }`}>
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab 3: Automated Reorder Engine */}
        {activeTab === "reorder" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-900 text-xs">Automated Reorder Engine Suggestions</h4>
                <p className="text-[11px] text-slate-400">Products requiring replenishment based on minimum safety stock levels</p>
              </div>
              <span className="px-3 py-1 bg-amber-100 text-amber-800 font-bold rounded-xl text-xs">
                Estimated Budget: ₹{reorderData.totalEstimatedBudget?.toLocaleString("en-IN", { minimumFractionDigits: 2 }) || "0.00"}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                    <th className="py-3.5 px-4">Product Name</th>
                    <th className="py-3.5 px-4">SKU</th>
                    <th className="py-3.5 px-4 text-center">Current Stock</th>
                    <th className="py-3.5 px-4 text-center">Min Safety Stock</th>
                    <th className="py-3.5 px-4 text-center">Suggested Reorder Qty</th>
                    <th className="py-3.5 px-4 text-right">Est. Unit Price</th>
                    <th className="py-3.5 px-4 text-right">Est. Total Cost</th>
                    <th className="py-3.5 px-4 text-center">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                  {reorderData.suggestions?.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-slate-400">
                        <CheckCircle2 size={32} className="mx-auto mb-2 text-emerald-500 opacity-40" />
                        All inventory items are well above safety stock levels. No reorder required!
                      </td>
                    </tr>
                  ) : (
                    reorderData.suggestions?.map((item: any, idx: number) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-slate-900">{item.productName}</td>
                        <td className="py-3.5 px-4 font-mono text-slate-500">{item.sku}</td>
                        <td className="py-3.5 px-4 text-center font-black text-rose-600">{item.currentStock}</td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-500">{item.minStock}</td>
                        <td className="py-3.5 px-4 text-center font-black text-blue-600">{item.suggestedReorderQuantity}</td>
                        <td className="py-3.5 px-4 text-right">₹{item.lastPurchasePrice.toFixed(2)}</td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900">₹{item.estimatedTotalCost.toFixed(2)}</td>
                        <td className="py-3.5 px-4 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            item.currentStock === 0 ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                          }`}>
                            {item.priority}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal: Stock Adjustment */}
        {isAdjOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-lg p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                  <SlidersHorizontal size={18} className="text-purple-600" /> New Inventory Adjustment
                </h3>
                <button onClick={() => setIsAdjOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleAdjustmentSubmit} className="space-y-4 text-xs font-semibold">
                
                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Product *</label>
                  <select
                    required
                    value={adjForm.productId}
                    onChange={(e) => setAdjForm({ ...adjForm, productId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                  >
                    <option value="">-- Select Product --</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Warehouse *</label>
                  <select
                    required
                    value={adjForm.warehouseId}
                    onChange={(e) => setAdjForm({ ...adjForm, warehouseId: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                  >
                    <option value="">-- Select Warehouse --</option>
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Adjustment Type *</label>
                    <select
                      value={adjForm.adjustmentType}
                      onChange={(e: any) => setAdjForm({ ...adjForm, adjustmentType: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    >
                      <option value="Increase">Increase (Stock Gain)</option>
                      <option value="Decrease">Decrease (Stock Shortage)</option>
                      <option value="Damage">Damage (Writedown)</option>
                      <option value="Expiry">Expiry (Write-off)</option>
                      <option value="Stock Count">Stock Count Override</option>
                      <option value="Manual Correction">Manual Correction</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Quantity *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={adjForm.quantity}
                      onChange={(e) => setAdjForm({ ...adjForm, quantity: parseInt(e.target.value, 10) || 1 })}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Adjustment Reason *</label>
                  <input
                    type="text"
                    required
                    placeholder="Annual physical stock audit count discrepancy"
                    value={adjForm.reason}
                    onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">Audit Remarks</label>
                  <textarea
                    rows={2}
                    placeholder="Additional notes for GL accounting entry..."
                    value={adjForm.remarks}
                    onChange={(e) => setAdjForm({ ...adjForm, remarks: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 focus:outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsAdjOpen(false)}
                    className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={adjLoading}
                    className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-purple-600/20"
                  >
                    {adjLoading && <RefreshCw size={14} className="animate-spin" />}
                    Confirm & Post Adjustment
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
