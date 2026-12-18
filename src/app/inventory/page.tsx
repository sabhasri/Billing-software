"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import { store, StockMovement, Product } from "@/lib/store";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  Warehouse,
  Package,
  TrendingUp,
  AlertTriangle,
  Clock,
  Search,
  Filter,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  SlidersHorizontal,
  History,
  Layers,
  BarChart3,
  ChevronDown,
  X,
  Plus,
  CheckCircle,
  RefreshCw,
  PackageOpen,
  Eye,
  Calendar,
  Building2,
  ShoppingCart,
  Undo2,
  Boxes,
  Activity,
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

// Warehouse assignments are now read dynamically from product database properties

// reserved qty (simulated — in production from open orders)
const RESERVED: Record<string | number, number> = { 1: 5, 4: 2, 5: 10, 6: 3, 9: 1 };

// ── Expiry helpers ─────────────────────────────────────────────────────────
function daysUntilExpiry(d: string): number | null {
  if (!d || d === "N/A") return null;
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86400000);
}
function isExpiringSoon(d: string): boolean {
  const days = daysUntilExpiry(d);
  return days !== null && days >= 0 && days <= 90;
}

// ── Stock status ───────────────────────────────────────────────────────────
type StockStatus = "Out of Stock" | "Critical" | "Low Stock" | "Healthy";

function getStockStatus(stock: number, minStock: number): StockStatus {
  if (stock <= 0) return "Out of Stock";
  if (stock < minStock) return "Critical";
  if (stock <= minStock * 1.5) return "Low Stock";
  return "Healthy";
}

const DEFAULT_STATUS_CONFIG = {
  badge: "bg-slate-100 text-slate-700 border border-slate-200",
  dot: "bg-slate-400",
  row: "",
};

const STATUS_CONFIG: Record<string, { badge: string; dot: string; row: string }> = {
  "Out of Stock": {
    badge: "bg-rose-100 text-rose-700 border border-rose-200",
    dot: "bg-rose-500 animate-pulse",
    row: "bg-rose-50/40",
  },
  Critical: {
    badge: "bg-red-100 text-red-700 border border-red-200",
    dot: "bg-red-500 animate-pulse",
    row: "bg-red-50/20",
  },
  "Low Stock": {
    badge: "bg-amber-100 text-amber-700 border border-amber-200",
    dot: "bg-amber-400",
    row: "bg-amber-50/20",
  },
  Healthy: {
    badge: "bg-emerald-100 text-emerald-700 border border-emerald-200",
    dot: "bg-emerald-500",
    row: "",
  },
};

// ── Movement type config ───────────────────────────────────────────────────
const DEFAULT_MOVEMENT_CONFIG = {
  label: "Movement",
  color: "bg-slate-100 text-slate-700 border border-slate-200",
  icon: <History size={11} />,
};

const MOVEMENT_CONFIG: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  Purchase: { label: "Purchase", color: "bg-emerald-100 text-emerald-700 border border-emerald-200", icon: <ArrowDownToLine size={11} /> },
  Sale: { label: "Sale", color: "bg-blue-100 text-blue-700 border border-blue-200", icon: <ShoppingCart size={11} /> },
  Transfer: { label: "Transfer", color: "bg-purple-100 text-purple-700 border border-purple-200", icon: <ArrowLeftRight size={11} /> },
  Adjustment: { label: "Adjustment", color: "bg-amber-100 text-amber-700 border border-amber-200", icon: <SlidersHorizontal size={11} /> },
  "Adjustment Increase": { label: "Adjustment (+)", color: "bg-amber-100 text-amber-700 border border-amber-200", icon: <SlidersHorizontal size={11} /> },
  "Adjustment Decrease": { label: "Adjustment (-)", color: "bg-amber-100 text-amber-700 border border-amber-200", icon: <SlidersHorizontal size={11} /> },
  Return: { label: "Return", color: "bg-slate-100 text-slate-600 border border-slate-200", icon: <Undo2 size={11} /> },
  "Purchase Return": { label: "Purchase Return", color: "bg-rose-100 text-rose-700 border border-rose-200", icon: <Undo2 size={11} /> },
  PURCHASE_RETURN: { label: "Purchase Return", color: "bg-rose-100 text-rose-700 border border-rose-200", icon: <Undo2 size={11} /> },
  "Purchase Return Cancel": { label: "Return Cancel", color: "bg-indigo-100 text-indigo-700 border border-indigo-200", icon: <Undo2 size={11} /> },
  PURCHASE_RETURN_CANCEL: { label: "Return Cancel", color: "bg-indigo-100 text-indigo-700 border border-indigo-200", icon: <Undo2 size={11} /> },
  "Opening Stock": { label: "Opening Stock", color: "bg-teal-100 text-teal-700 border border-teal-200", icon: <Boxes size={11} /> },
  Damage: { label: "Damage", color: "bg-red-100 text-red-700 border border-red-200", icon: <AlertTriangle size={11} /> },
};

function getMovementConfig(typeKey?: string) {
  if (!typeKey) return DEFAULT_MOVEMENT_CONFIG;
  return MOVEMENT_CONFIG[typeKey] ?? DEFAULT_MOVEMENT_CONFIG;
}

// ── Warehouse Tabs ─────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Stock Action Modal
// ─────────────────────────────────────────────────────────────────────────────
type ModalType = "stockIn" | "stockOut" | "transfer" | "adjust" | "history" | null;

interface ActionModalProps {
  type: ModalType;
  product: (Product & { warehouseName?: string }) | null;
  movements: StockMovement[];
  onClose: () => void;
  onCommit: (movement: Omit<StockMovement, "id" | "date"> & { deltaQty: number }) => void;
  warehouses: string[];
  currentUser?: any;
}

function ActionModal({ type, product, movements, onClose, onCommit, warehouses, currentUser }: ActionModalProps) {
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [destWh, setDestWh] = useState("");

  useEffect(() => {
    if (warehouses.length > 0) {
      const srcWh = product ? (product.warehouseName || "Main Store") : "Main Store";
      const defaultDest = warehouses.find((w) => w !== srcWh) || warehouses[0] || "";
      setDestWh(defaultDest);
    }
  }, [warehouses, product]);

  if (!type) return null;

  const productHistory = movements.filter((m) => m.productId === product?.id);

  const titles: Record<string, string> = {
    stockIn: "Stock In — Purchase / Receipt",
    stockOut: "Stock Out — Issue / Write-off",
    transfer: "Transfer Stock Between Warehouses",
    adjust: "Manual Stock Adjustment",
    history: "Movement History",
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    const qtyNum = parseFloat(qty);
    if (isNaN(qtyNum) || qtyNum <= 0) return;

    const srcWh = product.warehouseName || "Main Store";

    const movType: StockMovement["type"] =
      type === "stockIn" ? "Purchase" :
      type === "stockOut" ? "Sale" :
      type === "transfer" ? "Transfer" : "Adjustment";

    const delta =
      type === "stockOut" ? -qtyNum :
      type === "adjust" ? -qtyNum : // adjust sign controlled by note
      qtyNum;

    onCommit({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      type: movType,
      quantity: type === "stockOut" ? -qtyNum : qtyNum,
      sourceWarehouse: srcWh,
      destWarehouse: type === "transfer" ? destWh : type === "stockOut" ? "Customer" : srcWh,
      user: currentUser?.name || "Unknown User",
      note: note || titles[type],
      deltaQty: delta,
    });
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-3">
            {type === "stockIn" && <ArrowDownToLine size={18} className="text-emerald-600" />}
            {type === "stockOut" && <ArrowUpFromLine size={18} className="text-rose-600" />}
            {type === "transfer" && <ArrowLeftRight size={18} className="text-purple-600" />}
            {type === "adjust" && <SlidersHorizontal size={18} className="text-amber-600" />}
            {type === "history" && <History size={18} className="text-slate-600" />}
            <h3 className="font-extrabold text-sm text-slate-900">{titles[type]}</h3>
          </div>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-700 transition-colors">
            <X size={15} />
          </button>
        </div>

        <div className="p-6">
          {/* Product chip */}
          {product && type !== "history" && (
            <div className="mb-5 flex items-center gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
              <div className="w-10 h-10 rounded-lg bg-slate-200 flex items-center justify-center">
                <Package size={18} className="text-slate-500" />
              </div>
              <div>
                <p className="font-bold text-sm text-slate-900">{product.name}</p>
                <p className="text-[10px] text-slate-400 font-mono mt-0.5">{product.sku} · Stock: {product.stock} {product.unit}s</p>
              </div>
            </div>
          )}

          {/* History view */}
          {type === "history" && (
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {product && (
                <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
                  <Package size={16} className="text-slate-400" />
                  <div>
                    <p className="font-bold text-xs text-slate-900">{product.name}</p>
                    <p className="text-[10px] font-mono text-slate-400">{product.sku}</p>
                  </div>
                </div>
              )}
              {productHistory.length === 0 && (
                <p className="text-center text-slate-400 text-xs py-8">No movement history found for this product.</p>
              )}
              {productHistory.map((m: any) => {
                const movType = m.type || m.transactionType || m.movementType;
                const mc = getMovementConfig(movType);
                const isPositive = m.quantity > 0;
                return (
                  <div key={m.id} className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 hover:border-slate-200 transition-colors bg-slate-50/50">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 ${mc.color}`}>
                      {mc.icon}{mc.label}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-slate-600 font-semibold">{m.note}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{m.sourceWarehouse} → {m.destWarehouse} · {m.user}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className={`text-sm font-black ${isPositive ? "text-emerald-600" : "text-rose-600"}`}>
                        {isPositive ? "+" : ""}{m.quantity}
                      </p>
                      <p className="text-[9px] text-slate-400">{m.date}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Action form */}
          {type !== "history" && (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              {/* Transfer destination */}
              {type === "transfer" && (
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Destination Warehouse</label>
                  <select value={destWh} onChange={(e) => setDestWh(e.target.value)} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-slate-400">
                    {warehouses.filter((w) => w !== (product?.warehouseName || "Main Store")).map((w) => (
                      <option key={w}>{w}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">
                  {type === "adjust" ? "Adjustment Quantity (use – prefix to reduce)" : "Quantity"}
                </label>
                <input
                  type="number"
                  required
                  min={type === "stockOut" || type === "adjust" ? undefined : "1"}
                  step="any"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  placeholder={type === "adjust" ? "e.g. -5 or +20" : "Enter quantity"}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Note / Reason</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Received from supplier, Batch damaged..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-xs font-semibold focus:outline-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={onClose} className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl transition-colors">
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`flex-1 text-white font-bold text-xs py-2.5 rounded-xl transition-all active:scale-95 ${
                    type === "stockIn" ? "bg-violet-600 hover:bg-violet-700" :
                    type === "stockOut" ? "bg-rose-600 hover:bg-rose-700" :
                    type === "transfer" ? "bg-purple-600 hover:bg-purple-700" :
                    "bg-amber-500 hover:bg-amber-600"
                  }`}
                >
                  Confirm {type === "stockIn" ? "Stock In" : type === "stockOut" ? "Stock Out" : type === "transfer" ? "Transfer" : "Adjustment"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// DB inventory item shape
interface DBInventoryItem {
  id: string;
  name: string;
  sku: string;
  category: string;
  minStock: number;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  status: string;
  batchNo: string;
  expiryDate: string;
  totalStock: number;
  warehouses: { warehouseId: string; warehouseName: string; stock: number }[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Inventory Page
// ─────────────────────────────────────────────────────────────────────────────
export default function InventoryPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <InventoryPageContent />
    </PermissionGuard>
  );
}

function InventoryPageContent() {
  const [dbInventory, setDbInventory] = useState<DBInventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState("");
  const { user: currentUser } = useCurrentUser();
  const [mounted, setMounted] = useState(false);

  // Active warehouse tab
  const [activeWarehouse, setActiveWarehouse] = useState("All Warehouses");
  const [warehouseTabs, setWarehouseTabs] = useState<string[]>(["All Warehouses"]);
  const [warehousesList, setWarehousesList] = useState<string[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterStockStatus, setFilterStockStatus] = useState("All");
  const [filterExpiry, setFilterExpiry] = useState(false);

  // Movement history filters
  const [mvSearchQuery, setMvSearchQuery] = useState("");
  const [mvTypeFilter, setMvTypeFilter] = useState("All");

  // Modal
  const [modalType, setModalType] = useState<ModalType>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  // Active section tab
  const [activeSection, setActiveSection] = useState<"inventory" | "history">("inventory");

  const fetchInventory = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterCategory !== "All") params.append("category", filterCategory);
      if (filterStockStatus !== "All") params.append("stockStatus", filterStockStatus);
      if (activeWarehouse !== "All Warehouses") params.append("warehouse", activeWarehouse);
      if (searchQuery) params.append("search", searchQuery);

      const res = await fetch(`/api/inventory?${params}`);
      if (res.ok) {
        const data = await res.json();
        setDbInventory(data);
      }
    } catch (err) {
      console.error("Failed to fetch inventory:", err);
    } finally {
      setLoading(false);
      setLastUpdated(new Date().toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit", hour12: true,
      }));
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

  useEffect(() => {
    setMounted(true);
    fetchMovements();

    const fetchWarehouses = async () => {
      try {
        const res = await fetch("/api/warehouses");
        if (res.ok) {
          const data = await res.json();
          const names = data.map((w: any) => w.name);
          setWarehouseTabs(["All Warehouses", ...names]);
          setWarehousesList(names);
        }
      } catch (err) {
        console.error("Failed to fetch warehouses for inventory page", err);
      }
    };
    fetchWarehouses();
    fetchInventory();
  }, []);

  // ── Summary stats ────────────────────────────────────────────────────────
  const stats = useMemo(() => {
    const totalStockValue = dbInventory.reduce((sum, p) => sum + p.sellingPrice * p.totalStock, 0);
    const totalProducts = dbInventory.length;
    const lowStock = dbInventory.filter((p) => {
      const s = getStockStatus(p.totalStock, p.minStock);
      return s === "Critical" || s === "Low Stock";
    }).length;
    const outOfStock = dbInventory.filter((p) => p.totalStock <= 0).length;
    const expiringSoon = dbInventory.filter((p) => isExpiringSoon(p.expiryDate)).length;
    return { totalStockValue, totalProducts, lowStock, outOfStock, expiringSoon };
  }, [dbInventory]);

  // Map DB inventory items to the Product shape used by existing UI
  const products: (Product & { warehouseName?: string })[] = useMemo(() => dbInventory.map((item) => ({
    id: item.id,
    name: item.name,
    sku: item.sku,
    barcode: "",
    brand: "Generic",
    category: item.category,
    unit: item.unit,
    purchasePrice: item.purchasePrice,
    sellingPrice: item.sellingPrice,
    gstRate: 18,
    stock: item.totalStock,
    minStock: item.minStock,
    batchNo: item.batchNo,
    expiryDate: item.expiryDate,
    status: item.status as "Active" | "Inactive",
    warehouseName: item.warehouses[0]?.warehouseName || "Main Store",
  })), [dbInventory]);

  // ── Filtered inventory rows ──────────────────────────────────────────────
  const filteredInventory = useMemo(() => {
    return dbInventory.filter((p) => {
      const wh = p.warehouses[0]?.warehouseName || "Main Store";

      const matchesWh = activeWarehouse === "All Warehouses" || p.warehouses.some(w => w.warehouseName === activeWarehouse);

      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.sku.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesCat = filterCategory === "All" || p.category === filterCategory;

      const status = getStockStatus(p.totalStock, p.minStock);
      const matchesStockStatus = filterStockStatus === "All" || status === filterStockStatus;

      const matchesExpiry = !filterExpiry || isExpiringSoon(p.expiryDate);

      return matchesWh && matchesSearch && matchesCat && matchesStockStatus && matchesExpiry;
    });
  }, [dbInventory, activeWarehouse, searchQuery, filterCategory, filterStockStatus, filterExpiry]);

  // ── Filtered movements ───────────────────────────────────────────────────
  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      const matchesSearch =
        m.productName.toLowerCase().includes(mvSearchQuery.toLowerCase()) ||
        m.sku.toLowerCase().includes(mvSearchQuery.toLowerCase());
      const matchesType = mvTypeFilter === "All" || m.type === mvTypeFilter;
      return matchesSearch && matchesType;
    });
  }, [movements, mvSearchQuery, mvTypeFilter]);

  const categoriesList = useMemo(() => {
    const cats = [...new Set(dbInventory.map(p => p.category))];
    return cats.length > 0 ? cats : ["Hardware", "Electrical", "Paints", "Plumbing", "General"];
  }, [dbInventory]);

  // ── Open modal helpers ───────────────────────────────────────────────────
  const openModal = (type: ModalType, product: Product) => {
    setSelectedProduct(product);
    setModalType(type);
  };

  // ── Commit stock change via API ──────────────────────────────────────────
  const handleCommit = async (
    data: Omit<StockMovement, "id" | "date"> & { deltaQty: number }
  ) => {
    const { deltaQty, ...movData } = data;
    try {
      const isAdd = deltaQty > 0;
      const res = await fetch("/api/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: data.productId,
          type: isAdd ? "add" : "reduce",
          quantity: Math.abs(deltaQty),
          reason: data.note || "Manual adjustment from inventory page",
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        alert(err.error || "Failed to commit stock change");
        return;
      }
    } catch (err) {
      console.error("Inventory commit error:", err);
    }

    setModalType(null);
    await fetchInventory();
    await fetchMovements();
  };

  // ─────────────────────────────────────────────────────────────────────────
  if (!mounted) {
    return (
      <SidebarLayout>
        <div className="p-8 flex items-center justify-center h-64">
          <div className="flex flex-col items-center gap-3 text-slate-400">
            <RefreshCw size={28} className="animate-spin text-emerald-500" />
            <p className="text-sm font-semibold">Loading inventory…</p>
          </div>
        </div>
      </SidebarLayout>
    );
  }

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Inventory Management" subtitle={<>Inventory overview · Last updated: {lastUpdated}</>}>
          <a
              href="/inventory/dashboard"
              className="px-3.5 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-[11.5px] font-black flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Activity size={13} />
              Analytics Dashboard
            </a><a
              href="/inventory/transfers"
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-600 rounded-lg text-[11.5px] font-bold flex items-center gap-1.5 transition-colors border border-violet-100 cursor-pointer"
            >
              <ArrowLeftRight size={13} />
              Stock Transfers
            </a><a
              href="/inventory/adjustments"
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-600 rounded-lg text-[11.5px] font-bold flex items-center gap-1.5 transition-colors border border-violet-100 cursor-pointer"
            >
              <SlidersHorizontal size={13} />
              Stock Adjustments
            </a><a
              href="/inventory/alerts"
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-amber-700 rounded-lg text-[11.5px] font-bold flex items-center gap-1.5 transition-colors border border-amber-200 cursor-pointer"
            >
              <AlertTriangle size={13} />
              Low Stock Alerts
            </a><a
              href="/reports/inventory"
              className="px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-600 rounded-lg text-[11.5px] font-bold flex items-center gap-1.5 transition-colors border border-violet-100 cursor-pointer"
            >
              <BarChart3 size={13} />
              Analytics
            </a><button
              onClick={() => fetchInventory()}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 bg-white transition-colors cursor-pointer"
              title="Refresh"
            >
              <RefreshCw size={13} />
            </button>
        </PageHeader>
        <div className="bm-page-body">


        {/* ── Compact Stat Bar ─────────────────────────────────────────── */}
        <div className="bm-stats">
          <span className="font-semibold text-slate-500">
            <b className="text-[13px] text-slate-900">{getCurrencySymbol()}{stats.totalStockValue.toLocaleString("en-IN")}</b> stock value
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-slate-500">
            <b className="text-[13px] text-slate-900">{stats.totalProducts}</b> total products
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-amber-600">
            <b className="text-[13px]">{stats.lowStock}</b> low stock
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-rose-600">
            <b className="text-[13px]">{stats.outOfStock}</b> out of stock
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-orange-600">
            <b className="text-[13px]">{stats.expiringSoon}</b> expiring &lt;90d
          </span>
        </div>

        {/* ── Section Tabs ──────────────────────────────────────────────── */}
        <div className="flex gap-1 bg-slate-100 rounded-xl p-1 w-fit">
          {(["inventory", "history"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setActiveSection(s)}
              className={`px-5 py-2 rounded-lg text-[11.5px] font-bold transition-all capitalize cursor-pointer ${
                activeSection === s
                  ? "bg-white text-violet-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              {s === "inventory" ? "📦 Inventory Table" : "📋 Movement History"}
            </button>
          ))}
        </div>

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* INVENTORY TABLE SECTION                                         */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        {activeSection === "inventory" && (
          <>
            <div className="flex gap-1 border-b border-slate-200">
              {warehouseTabs.map((wh) => {
                const count =
                  wh === "All Warehouses"
                    ? products.length
                    : dbInventory.filter((p) => p.warehouses.some(w => w.warehouseName === wh)).length;
                return (
                  <button
                    key={wh}
                    onClick={() => setActiveWarehouse(wh)}
                    className={`flex items-center gap-1.5 px-3.5 py-2 text-[11.5px] font-bold border-b-2 transition-all -mb-px cursor-pointer ${
                      activeWarehouse === wh
                        ? "border-violet-500 text-violet-700"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    <Warehouse size={12} />
                    {wh}
                    <span className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-black ${
                      activeWarehouse === wh ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-500"
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* ── Filters Bar ───────────────────────────────────────────── */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product or SKU..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              {/* Category */}
              <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="py-2 px-2.5 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer">
                <option value="All">All Categories</option>
                {categoriesList.map((c) => <option key={c}>{c}</option>)}
              </select>

              {/* Stock Status */}
              <select value={filterStockStatus} onChange={(e) => setFilterStockStatus(e.target.value)} className="py-2 px-2.5 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer">
                <option value="All">All Stock Levels</option>
                <option>Healthy</option>
                <option>Low Stock</option>
                <option>Critical</option>
                <option>Out of Stock</option>
              </select>

              {/* Expiring Soon toggle */}
              <button
                onClick={() => setFilterExpiry(!filterExpiry)}
                className={`py-2 px-2.5 rounded-lg border text-[11.5px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  filterExpiry
                    ? "bg-orange-500 text-white border-orange-500"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Clock size={13} />
                Expiring Soon
              </button>

              {/* Result count */}
              <span className="ml-auto text-[10.5px] text-slate-400 font-bold">
                {filteredInventory.length} / {products.length} items
              </span>
            </div>

            {/* ── Inventory Table ───────────────────────────────────────── */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50">
                      <th className="py-2.5 px-3 text-left">Product</th>
                      <th className="py-2.5 px-2 text-left">SKU</th>
                      <th className="py-2.5 px-2 text-left">Warehouse</th>
                      <th className="py-2.5 px-2 text-right">Current</th>
                      <th className="py-2.5 px-2 text-right">Reserved</th>
                      <th className="py-2.5 px-2 text-right">Available</th>
                      <th className="py-2.5 px-2 text-left">Batch</th>
                      <th className="py-2.5 px-2 text-left">Expiry</th>
                      <th className="py-2.5 px-2 text-left">Last Movement</th>
                      <th className="py-2.5 px-2 text-center">Status</th>
                      <th className="py-2.5 px-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredInventory.map((p) => {
                      const dbItem = dbInventory.find(d => d.id === p.id);
                      const wh = dbItem?.warehouses[0]?.warehouseName || "Main Store";
                      const stock = p.totalStock;
                      const reserved = 0;
                      const available = Math.max(0, stock);
                      const status = getStockStatus(stock, p.minStock);
                      const sc = STATUS_CONFIG[status] ?? DEFAULT_STATUS_CONFIG;
                      const expiring = isExpiringSoon(p.expiryDate);
                      const days = daysUntilExpiry(p.expiryDate);

                      // Last movement for this product
                      const lastMv: any = movements.find((m) => m.productId === p.id);
                      const lastMvConfig = lastMv ? getMovementConfig(lastMv.type || lastMv.transactionType || lastMv.movementType) : null;

                      return (
                        <tr key={p.id} className={`hover:bg-slate-50/70 transition-colors ${sc.row}`}>

                          {/* Product */}
                          <td className="py-2 px-3 font-bold text-slate-900">
                            <div className="flex items-center gap-2">
                              <div className="w-6 h-6 rounded-md bg-slate-100 flex items-center justify-center flex-shrink-0">
                                <Package size={12} className="text-slate-400" />
                              </div>
                              <div>
                                <span className="block leading-tight">{p.name}</span>
                                <span className="text-[9px] text-slate-400 font-semibold">{p.category} · {p.unit}</span>
                              </div>
                            </div>
                          </td>

                          {/* SKU */}
                          <td className="py-2 px-2 font-mono text-slate-500 text-[9.5px]">{p.sku}</td>

                          {/* Warehouse */}
                          <td className="py-2 px-2">
                            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-slate-600">
                              <Building2 size={10} className="text-slate-400" />
                              {wh}
                            </span>
                          </td>

                          {/* Current Stock */}
                          <td className="py-2 px-2 text-right font-extrabold text-slate-900">{stock}</td>

                          {/* Reserved */}
                          <td className="py-2 px-2 text-right text-slate-400 font-semibold">{reserved}</td>

                          {/* Available */}
                          <td className="py-2 px-2 text-right">
                            <span className={`font-extrabold ${available > 0 ? "text-emerald-700" : "text-rose-600"}`}>{available}</span>
                          </td>

                          {/* Batch */}
                          <td className="py-2 px-2 font-mono text-slate-500 text-[9.5px]">{p.batchNo}</td>

                          {/* Expiry */}
                          <td className="py-2 px-2">
                            {p.expiryDate === "N/A" ? (
                              <span className="text-slate-300 text-[10.5px]">N/A</span>
                            ) : (
                              <div className="flex items-center gap-1">
                                {expiring && <AlertTriangle size={9} className="text-orange-500 flex-shrink-0" />}
                                <span className={`text-[10.5px] font-semibold ${expiring ? "text-orange-600" : "text-slate-500"}`}>
                                  {p.expiryDate}
                                </span>
                                {days !== null && days <= 90 && (
                                  <span className="text-[9px] text-orange-400 font-bold">({days}d)</span>
                                )}
                              </div>
                            )}
                          </td>

                          {/* Last Movement */}
                          <td className="py-2 px-2">
                            {lastMv && lastMvConfig ? (
                              <div>
                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold ${lastMvConfig.color}`}>
                                  {lastMvConfig.icon}{lastMvConfig.label}
                                </span>
                                <p className="text-[9px] text-slate-400 mt-0.5">{lastMv.date.split(" ")[0]}</p>
                              </div>
                            ) : (
                              <span className="text-slate-300 text-[10.5px]">—</span>
                            )}
                          </td>

                          {/* Status Badge */}
                          <td className="py-2 px-2 text-center">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold ${sc.badge}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${sc.dot}`} />
                              {status}
                            </span>
                          </td>

                          {/* Action Buttons */}
                          <td className="py-2 px-3 text-center">
                            {(() => {
                              const prod = products.find(pr => pr.id === p.id) || products[0];
                              return (
                                <div className="inline-flex gap-0.5">
                                  <button onClick={() => prod && openModal("stockIn", prod)} title="Stock In" className="p-1 rounded-md hover:bg-emerald-50 text-slate-400 hover:text-emerald-700 transition-colors">
                                    <ArrowDownToLine size={12} />
                                  </button>
                                  <button onClick={() => prod && openModal("stockOut", prod)} title="Stock Out" className="p-1 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors">
                                    <ArrowUpFromLine size={12} />
                                  </button>
                                  <button onClick={() => prod && openModal("transfer", prod)} title="Transfer" className="p-1 rounded-md hover:bg-violet-50 text-slate-400 hover:text-violet-600 transition-colors">
                                    <ArrowLeftRight size={12} />
                                  </button>
                                  <button onClick={() => prod && openModal("adjust", prod)} title="Adjust" className="p-1 rounded-md hover:bg-amber-50 text-slate-400 hover:text-amber-600 transition-colors">
                                    <SlidersHorizontal size={12} />
                                  </button>
                                  <button onClick={() => prod && openModal("history", prod)} title="History" className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                                    <History size={12} />
                                  </button>
                                </div>
                              );
                            })()}
                          </td>
                        </tr>
                      );
                    })}

                    {filteredInventory.length === 0 && (
                      <tr>
                        <td colSpan={11} className="py-16 text-center">
                          <div className="flex flex-col items-center gap-2">
                            <PackageOpen size={28} className="text-slate-300" />
                            <p className="text-slate-400 text-xs font-semibold">No inventory items match your filters.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Table footer */}
              <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10.5px] text-slate-400 font-semibold">
                  Showing <span className="text-slate-700 font-bold">{filteredInventory.length}</span> of {products.length} items
                </p>
                <div className="flex items-center gap-3 text-[10.5px] font-semibold">
                  <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" />Out of Stock</span>
                  <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-red-500" />Critical</span>
                  <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" />Low Stock</span>
                  <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Healthy</span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ═══════════════════════════════════════════════════════════════ */}
        {/* MOVEMENT HISTORY SECTION                                        */}
        {/* ═══════════════════════════════════════════════════════════════ */}
        {activeSection === "history" && (
          <div className="space-y-3">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={mvSearchQuery}
                  onChange={(e) => setMvSearchQuery(e.target.value)}
                  placeholder="Search product or SKU..."
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
              </div>

              <select value={mvTypeFilter} onChange={(e) => setMvTypeFilter(e.target.value)} className="py-2 px-2.5 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer">
                <option value="All">All Types</option>
                {Object.keys(MOVEMENT_CONFIG).map((t) => <option key={t}>{t}</option>)}
              </select>

              <span className="ml-auto text-[10.5px] text-slate-400 font-bold">{filteredMovements.length} records</span>
            </div>

            {/* History Table */}
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50">
                      <th className="py-2.5 px-3 text-left">Date & Time</th>
                      <th className="py-2.5 px-2 text-left">Product</th>
                      <th className="py-2.5 px-2 text-left">SKU</th>
                      <th className="py-2.5 px-2 text-center">Movement Type</th>
                      <th className="py-2.5 px-2 text-right">Quantity</th>
                      <th className="py-2.5 px-2 text-left">Source</th>
                      <th className="py-2.5 px-2 text-left">Destination</th>
                      <th className="py-2.5 px-2 text-left">Performed By</th>
                      <th className="py-2.5 px-3 text-left">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {filteredMovements.map((m: any) => {
                      const movType = m.type || m.transactionType || m.movementType;
                      const mc = getMovementConfig(movType);
                      const isPositive = m.quantity > 0;
                      return (
                        <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">

                          {/* Date */}
                          <td className="py-2 px-3 text-slate-500 font-mono text-[9.5px]">
                            <div className="flex items-center gap-1.5">
                              <Calendar size={9} className="text-slate-300 flex-shrink-0" />
                              {m.date}
                            </div>
                          </td>

                          {/* Product */}
                          <td className="py-2 px-2 font-bold text-slate-900">{m.productName}</td>

                          {/* SKU */}
                          <td className="py-2 px-2 font-mono text-slate-400 text-[9.5px]">{m.sku}</td>

                          {/* Type Badge */}
                          <td className="py-2 px-2 text-center">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9.5px] font-bold ${mc.color}`}>
                              {mc.icon}{mc.label}
                            </span>
                          </td>

                          {/* Quantity */}
                          <td className="py-2 px-2 text-right">
                            <span className={`font-extrabold text-[12.5px] ${isPositive ? "text-emerald-600" : "text-rose-600"}`}>
                              {isPositive ? "+" : ""}{m.quantity}
                            </span>
                          </td>

                          {/* Source */}
                          <td className="py-2 px-2 text-slate-600 font-semibold">
                            <span className="flex items-center gap-1">
                              <Building2 size={9} className="text-slate-300" />
                              {m.sourceWarehouse}
                            </span>
                          </td>

                          {/* Destination */}
                          <td className="py-2 px-2 text-slate-600 font-semibold">
                            <span className="flex items-center gap-1">
                              <Building2 size={9} className="text-slate-300" />
                              {m.destWarehouse}
                            </span>
                          </td>

                          {/* User */}
                          <td className="py-2 px-2">
                            <span className="inline-flex items-center gap-1.5 bg-slate-100 px-2 py-0.5 rounded-full text-[9.5px] font-bold text-slate-600">
                              {m.user}
                            </span>
                          </td>

                          {/* Note */}
                          <td className="py-2 px-3 text-slate-500 max-w-48 truncate">{m.note}</td>
                        </tr>
                      );
                    })}

                    {filteredMovements.length === 0 && (
                      <tr>
                        <td colSpan={9} className="py-16 text-center">
                          <div className="flex flex-col items-center gap-2">
                            <History size={28} className="text-slate-300" />
                            <p className="text-slate-400 text-xs font-semibold">No movement records found.</p>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-3 py-2 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[10.5px] text-slate-400 font-semibold">
                  <span className="text-slate-700 font-bold">{filteredMovements.length}</span> movement records
                </p>
                <div className="flex items-center gap-2 text-[10px] font-semibold flex-wrap">
                  {Array.from(new Map(Object.values(MOVEMENT_CONFIG).map((cfg) => [cfg.label, cfg])).values()).map((cfg) => (
                    <span key={cfg.label} className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full ${cfg.color}`}>
                      {cfg.icon}{cfg.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        </div>
      </div>

      {/* ── Action Modals ─────────────────────────────────────────────────── */}
      <ActionModal
        type={modalType}
        product={selectedProduct}
        movements={movements}
        onClose={() => setModalType(null)}
        onCommit={handleCommit}
        warehouses={warehousesList}
        currentUser={currentUser}
      />
    </SidebarLayout>
  );
}
