"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import { getCachedStoreConfig } from "@/lib/storeConfig";
import {
  Building2,
  Plus,
  Search,
  Warehouse as WarehouseIcon,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  PackageX,
  Edit2,
  Trash2,
  Eye,
  Star,
  RefreshCw,
  X,
  User,
  Phone,
  Mail,
  MapPin,
  Boxes,
  IndianRupee,
  ArrowLeftRight,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Check,
  AlertCircle,
  FileText,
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

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
  description: string;
  type: string;
  managerId?: string;
  managerName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  capacity: number;
  status: string;
  isDefault: boolean;
  allowSales: boolean;
  allowPurchases: boolean;
  allowTransfers: boolean;
  totalProducts: number;
  totalQuantity: number;
  totalValue: number;
  createdAt: string;
  updatedAt: string;
}

interface UserOption {
  id: string;
  name: string;
  email: string;
}

export default function WarehousesPage() {
  return (
    <PermissionGuard permission="inventory.view">
      <WarehousesPageContent />
    </PermissionGuard>
  );
}

function WarehousesPageContent() {
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [usersList, setUsersList] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Toast state
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [filterType, setFilterType] = useState("All");
  const [sortBy, setSortBy] = useState<"name" | "inventoryValue" | "products" | "createdAt">("name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"create" | "edit" | "viewDetails" | "deleteConfirm" | null>(null);
  const [selectedWarehouse, setSelectedWarehouse] = useState<WarehouseItem | null>(null);
  const [warehouseInventory, setWarehouseInventory] = useState<any[]>([]);
  const [inventoryLoading, setInventoryLoading] = useState(false);

  // Form Field States
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formType, setFormType] = useState("Main Store");
  const [formManagerId, setFormManagerId] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formCity, setFormCity] = useState("Delhi");
  const [formState, setFormState] = useState("Delhi");
  const [formCapacity, setFormCapacity] = useState("10000");
  const [formIsDefault, setFormIsDefault] = useState(false);
  const [formStatus, setFormStatus] = useState("Active");
  const [formAllowSales, setFormAllowSales] = useState(true);
  const [formAllowPurchases, setFormAllowPurchases] = useState(true);
  const [formAllowTransfers, setFormAllowTransfers] = useState(true);

  const currencySymbol = getCurrencySymbol();

  // Aggregate Stat Bar Totals
  const aggregateStats = useMemo(() => ({
    count: warehouses.length,
    totalProducts: warehouses.reduce((sum, w) => sum + (w.totalProducts || 0), 0),
    totalQuantity: warehouses.reduce((sum, w) => sum + (w.totalQuantity || 0), 0),
    totalValue: warehouses.reduce((sum, w) => sum + (w.totalValue || 0), 0),
  }), [warehouses]);

  // Fetch Warehouses API
  const fetchWarehouses = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (filterType !== "All") params.append("type", filterType);
      params.append("sortBy", sortBy);
      params.append("sortOrder", sortOrder);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/warehouses?${params}`);
      if (!res.ok) {
        if (res.status === 403) throw new Error("Access Denied: You do not have permission to view Warehouses.");
        throw new Error(`Failed to fetch warehouses (HTTP ${res.status})`);
      }
      const json = await res.json();
      const list = Array.isArray(json) ? json : json.warehouses || [];
      setWarehouses(list);
      setTotalCount(Array.isArray(json) ? json.length : json.total || list.length);
    } catch (err: any) {
      console.error("Fetch Warehouses Error:", err);
      setError(err?.message || "Failed to load warehouse catalog");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWarehouses();
  }, [searchQuery, filterStatus, filterType, sortBy, sortOrder, currentPage, pageSize]);

  // Load User Manager Options
  useEffect(() => {
    async function loadUsers() {
      try {
        const res = await fetch("/api/users");
        if (res.ok) {
          const data = await res.json();
          const uList = Array.isArray(data) ? data : data.users || [];
          setUsersList(uList.map((u: any) => ({ id: u.id, name: u.name, email: u.email })));
        }
      } catch (err) {
        console.error("Failed to load users for warehouse managers", err);
      }
    }
    loadUsers();
  }, []);

  // Reset Form
  const resetForm = () => {
    setFormName("");
    setFormCode("");
    setFormDescription("");
    setFormType("Main Store");
    setFormManagerId("");
    setFormPhone("");
    setFormEmail("");
    setFormAddress("");
    setFormCity("Delhi");
    setFormState("Delhi");
    setFormCapacity("10000");
    setFormIsDefault(false);
    setFormStatus("Active");
    setFormAllowSales(true);
    setFormAllowPurchases(true);
    setFormAllowTransfers(true);
  };

  // Handle Open Create Modal
  const handleOpenCreate = () => {
    resetForm();
    setActiveModal("create");
  };

  // Handle Open Edit Modal
  const handleOpenEdit = (wh: WarehouseItem) => {
    setSelectedWarehouse(wh);
    setFormName(wh.name);
    setFormCode(wh.code);
    setFormDescription(wh.description || "");
    setFormType(wh.type || "Main Store");
    setFormManagerId(wh.managerId || "");
    setFormPhone(wh.phone || "");
    setFormEmail(wh.email || "");
    setFormAddress(wh.address || "");
    setFormCity(wh.city || "Delhi");
    setFormState(wh.state || "Delhi");
    setFormCapacity(String(wh.capacity || 10000));
    setFormIsDefault(wh.isDefault);
    setFormStatus(wh.status);
    setFormAllowSales(wh.allowSales);
    setFormAllowPurchases(wh.allowPurchases);
    setFormAllowTransfers(wh.allowTransfers);
    setActiveModal("edit");
  };

  // Handle View Details & Inventory Drawer
  const handleViewDetails = async (wh: WarehouseItem) => {
    setSelectedWarehouse(wh);
    setActiveModal("viewDetails");
    setInventoryLoading(true);
    try {
      const res = await fetch(`/api/warehouses/${wh.id}/inventory`);
      if (res.ok) {
        const json = await res.json();
        setWarehouseInventory(json.inventory || []);
      }
    } catch (err) {
      console.error("Failed to fetch warehouse inventory", err);
    } finally {
      setInventoryLoading(false);
    }
  };

  // Handle Set As Default Warehouse
  const handleSetDefault = async (whId: string) => {
    try {
      const res = await fetch("/api/warehouses/default", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ warehouseId: whId }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to set default warehouse");
      }
      triggerToast("System Default Warehouse updated successfully!", "success");
      fetchWarehouses();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Submit Create Warehouse
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return triggerToast("Warehouse Name is required", "error");

    try {
      const res = await fetch("/api/warehouses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          code: formCode || undefined,
          description: formDescription,
          type: formType,
          managerId: formManagerId || undefined,
          phone: formPhone,
          email: formEmail,
          address: formAddress,
          city: formCity,
          state: formState,
          capacity: parseInt(formCapacity, 10) || 10000,
          isDefault: formIsDefault,
          status: formStatus,
          allowSales: formAllowSales,
          allowPurchases: formAllowPurchases,
          allowTransfers: formAllowTransfers,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to create warehouse");
      }

      triggerToast(`Warehouse "${formName}" created successfully!`, "success");
      setActiveModal(null);
      fetchWarehouses();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Submit Edit Warehouse
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWarehouse) return;
    if (!formName.trim()) return triggerToast("Warehouse Name is required", "error");

    try {
      const res = await fetch(`/api/warehouses/${selectedWarehouse.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          code: formCode,
          description: formDescription,
          type: formType,
          managerId: formManagerId || undefined,
          phone: formPhone,
          email: formEmail,
          address: formAddress,
          city: formCity,
          state: formState,
          capacity: parseInt(formCapacity, 10) || 10000,
          isDefault: formIsDefault,
          status: formStatus,
          allowSales: formAllowSales,
          allowPurchases: formAllowPurchases,
          allowTransfers: formAllowTransfers,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update warehouse");
      }

      triggerToast(`Warehouse "${formName}" updated successfully!`, "success");
      setActiveModal(null);
      fetchWarehouses();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Submit Soft Delete Warehouse
  const handleDeleteConfirm = async () => {
    if (!selectedWarehouse) return;
    try {
      const res = await fetch(`/api/warehouses/${selectedWarehouse.id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to deactivate warehouse");
      }
      triggerToast(`Warehouse "${selectedWarehouse.name}" set to Inactive`, "info");
      setActiveModal(null);
      fetchWarehouses();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Warehouse Management" subtitle={<>Manage warehouses, default dispatch location, manager assignments &amp; stock valuation</>}>
          <button
              onClick={fetchWarehouses}
              disabled={loading}
              className="px-3 py-2 bg-white hover:bg-slate-50 text-slate-600 rounded-lg text-[11.5px] font-bold flex items-center gap-1.5 transition-colors border border-slate-200 cursor-pointer"
            >
              <RefreshCw size={13} className={loading ? "animate-spin text-violet-500" : ""} />
              <span>Refresh</span>
            </button><CanDo permission="warehouses.create">
              <button
                onClick={handleOpenCreate}
                className="px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-[11.5px] font-black flex items-center gap-1.5 transition-all shadow-sm cursor-pointer"
              >
                <Plus size={14} />
                <span>Create New Warehouse</span>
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


        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{aggregateStats.count}</b> warehouses</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{aggregateStats.totalProducts}</b> total products</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{aggregateStats.totalQuantity.toLocaleString("en-IN")}</b> total qty</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{currencySymbol}{aggregateStats.totalValue.toLocaleString("en-IN")}</b> combined stock value</span>
        </div>

        {/* Error Alert State */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-800 flex items-start gap-4 shadow-sm animate-in fade-in">
            <AlertCircle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-extrabold text-sm text-rose-900">Warehouse Loading Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchWarehouses}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search by Code, Name, City, Manager..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          {/* Type Filter */}
          <select
            value={filterType}
            onChange={(e) => { setFilterType(e.target.value); setCurrentPage(1); }}
            className="py-2 px-3 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
          >
            <option value="All">All Warehouse Types</option>
            <option value="Main Store">Main Store</option>
            <option value="Branch">Branch</option>
            <option value="Distribution Center">Distribution Center</option>
            <option value="Godown">Godown</option>
            <option value="Retail Outlet">Retail Outlet</option>
          </select>

          {/* Status Filter */}
          <select
            value={filterStatus}
            onChange={(e) => { setFilterStatus(e.target.value); setCurrentPage(1); }}
            className="py-2 px-3 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>
        </div>

        {/* Sort Row */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-400 -mt-2">
          <span>Sort By:</span>
          <button
            onClick={() => setSortBy("name")}
            className={`px-2.5 py-1 rounded-lg ${sortBy === "name" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            Name
          </button>
          <button
            onClick={() => setSortBy("inventoryValue")}
            className={`px-2.5 py-1 rounded-lg ${sortBy === "inventoryValue" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            Stock Value
          </button>
          <button
            onClick={() => setSortBy("products")}
            className={`px-2.5 py-1 rounded-lg ${sortBy === "products" ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"}`}
          >
            Products
          </button>
          <button
            onClick={() => setSortOrder(sortOrder === "asc" ? "desc" : "asc")}
            className="ml-1 px-2.5 py-1 bg-violet-50 text-violet-700 rounded-lg font-mono text-[10.5px] font-extrabold"
          >
            {sortOrder === "asc" ? "↑ ASC" : "↓ DESC"}
          </button>
        </div>

        {/* Loading Skeletons */}
        {loading && warehouses.length === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="bg-white p-6 rounded-3xl border border-slate-200 space-y-4 animate-pulse">
                <div className="h-6 w-32 bg-slate-200 rounded-md" />
                <div className="h-4 w-48 bg-slate-200 rounded-md" />
                <div className="h-10 bg-slate-100 rounded-xl" />
              </div>
            ))}
          </div>
        )}

        {/* Warehouses Grid Cards */}
        {!loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {warehouses.map((wh) => (
              <div
                key={wh.id}
                className={`bg-white rounded-2xl border p-4 shadow-xs flex flex-col justify-between transition-all hover:shadow-md ${
                  wh.isDefault ? "border-violet-300 ring-1 ring-violet-300" : "border-slate-200"
                }`}
              >
                <div>
                  {/* Top Bar Badges */}
                  <div className="flex justify-between items-start mb-2.5 flex-wrap gap-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-extrabold text-[10px] px-2 py-0.5 bg-violet-50 text-violet-700 rounded-md border border-violet-100">
                        {wh.code}
                      </span>
                      {wh.isDefault && (
                        <span className="bg-violet-600 text-white text-[9px] font-black px-2 py-0.5 rounded-full flex items-center gap-1">
                          <Star size={9} className="fill-white" /> System Default
                        </span>
                      )}
                    </div>

                    <span className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                      wh.status === "Active" ? "bg-emerald-100 text-emerald-800 border border-emerald-200" : "bg-slate-100 text-slate-500"
                    }`}>
                      {wh.status}
                    </span>
                  </div>

                  {/* Warehouse Name & Type */}
                  <h3 className="font-black text-slate-900 text-[14px] flex items-center gap-2">
                    <span className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
                      <WarehouseIcon size={12} />
                    </span>
                    <span>{wh.name}</span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400 font-semibold mt-0.5 ml-8">{wh.type} &nbsp;·&nbsp; {wh.city}</p>

                  {/* Manager & Address Info */}
                  <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1.5 text-[11px] font-semibold text-slate-600">
                    <div className="flex items-center gap-2">
                      <User size={12} className="text-slate-300 shrink-0" />
                      <span>Manager: <strong className="text-slate-900">{wh.managerName}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Phone size={12} className="text-slate-300 shrink-0" />
                      <span>{wh.phone}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin size={12} className="text-slate-300 shrink-0" />
                      <span className="truncate">{wh.address}</span>
                    </div>
                  </div>

                  {/* Metrics Box */}
                  <div className="mt-2.5 bg-violet-50/40 rounded-xl p-2.5 grid grid-cols-3 gap-1 text-center border border-violet-100/70">
                    <div>
                      <span className="text-[8px] font-extrabold uppercase text-violet-300 tracking-wide block">Products</span>
                      <span className="font-extrabold text-[13px] text-slate-900">{wh.totalProducts}</span>
                    </div>
                    <div>
                      <span className="text-[8px] font-extrabold uppercase text-violet-300 tracking-wide block">Total Qty</span>
                      <span className="font-extrabold text-[13px] text-slate-900">{wh.totalQuantity.toLocaleString("en-IN")}</span>
                    </div>
                    <div>
                      <span className="text-[8px] font-extrabold uppercase text-violet-300 tracking-wide block">Stock Value</span>
                      <span className="font-extrabold text-[12px] text-emerald-700">{currencySymbol}{wh.totalValue.toLocaleString("en-IN")}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Actions Bar */}
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    onClick={() => handleViewDetails(wh)}
                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Eye size={12} />
                    <span>View Stock</span>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {!wh.isDefault && (
                      <button
                        onClick={() => handleSetDefault(wh.id)}
                        title="Set as System Default Warehouse"
                        className="px-2 py-1.5 bg-violet-50 hover:bg-violet-100 text-violet-700 text-[11px] font-extrabold rounded-lg border border-violet-200 flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Star size={11} />
                        <span>Set Default</span>
                      </button>
                    )}

                    <CanDo permission="warehouses.edit">
                      <button
                        onClick={() => handleOpenEdit(wh)}
                        title="Edit Warehouse"
                        className="p-1.5 hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-lg transition-colors cursor-pointer"
                      >
                        <Edit2 size={13} />
                      </button>
                    </CanDo>

                    <CanDo permission="warehouses.delete">
                      {!wh.isDefault && (
                        <button
                          onClick={() => { setSelectedWarehouse(wh); setActiveModal("deleteConfirm"); }}
                          title="Deactivate Warehouse"
                          className="p-1.5 hover:bg-rose-50 text-rose-500 hover:text-rose-700 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </CanDo>
                  </div>
                </div>

              </div>
            ))}

            {warehouses.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
                <Building2 className="mx-auto mb-2 text-slate-300" size={40} />
                <p className="text-xs font-semibold">No warehouses match the selected filters.</p>
              </div>
            )}
          </div>
        )}

        {/* ── CREATE / EDIT WAREHOUSE MODAL ───────────────────────────────────── */}
        {(activeModal === "create" || activeModal === "edit") && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Building2 size={20} className="text-emerald-600" />
                  <span>{activeModal === "create" ? "Create New ERP Warehouse" : `Edit Warehouse: ${selectedWarehouse?.name}`}</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={activeModal === "create" ? handleCreateSubmit : handleEditSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Warehouse Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. North Regional Distribution Hub"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Code */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Warehouse Code (Auto-generated if empty)</label>
                    <input
                      type="text"
                      placeholder="e.g. WH-NORTH-01"
                      value={formCode}
                      onChange={(e) => setFormCode(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Type */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Warehouse Type *</label>
                    <select
                      value={formType}
                      onChange={(e) => setFormType(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      <option value="Main Store">Main Store</option>
                      <option value="Branch">Branch</option>
                      <option value="Distribution Center">Distribution Center</option>
                      <option value="Godown">Godown</option>
                      <option value="Retail Outlet">Retail Outlet</option>
                    </select>
                  </div>

                  {/* Manager */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Assigned Manager</label>
                    <select
                      value={formManagerId}
                      onChange={(e) => setFormManagerId(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      <option value="">Select Staff Manager</option>
                      {usersList.map((u) => (
                        <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                      ))}
                    </select>
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Contact Phone</label>
                    <input
                      type="text"
                      placeholder="+91 98765 43210"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Email */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Contact Email</label>
                    <input
                      type="email"
                      placeholder="warehouse@billmaster.com"
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Address */}
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Street Address</label>
                    <input
                      type="text"
                      placeholder="Plot 42, Industrial Area Phase 2"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* City */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">City</label>
                    <input
                      type="text"
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* State */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">State</label>
                    <input
                      type="text"
                      value={formState}
                      onChange={(e) => setFormState(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>

                {/* Module Toggles */}
                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <span className="block text-[11px] font-extrabold uppercase text-slate-600">Module Permissions & Defaults</span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                      <input type="checkbox" checked={formAllowSales} onChange={(e) => setFormAllowSales(e.target.checked)} className="rounded text-emerald-600 focus:ring-violet-500" />
                      <span>Allow Sales</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                      <input type="checkbox" checked={formAllowPurchases} onChange={(e) => setFormAllowPurchases(e.target.checked)} className="rounded text-emerald-600 focus:ring-violet-500" />
                      <span>Allow Purchases</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                      <input type="checkbox" checked={formAllowTransfers} onChange={(e) => setFormAllowTransfers(e.target.checked)} className="rounded text-emerald-600 focus:ring-violet-500" />
                      <span>Allow Transfers</span>
                    </label>
                  </div>
                </div>

                {/* Submit Action Bar */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer"
                  >
                    {activeModal === "create" ? "Save Warehouse" : "Update Warehouse Record"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── VIEW WAREHOUSE DETAILS & INVENTORY DRAWER ────────────────────── */}
        {activeModal === "viewDetails" && selectedWarehouse && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full border border-slate-100 p-6 space-y-5 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-4 border-slate-100">
                <div>
                  <span className="font-mono font-bold text-xs text-emerald-600">{selectedWarehouse.code}</span>
                  <h3 className="font-black text-slate-900 text-xl">{selectedWarehouse.name}</h3>
                  <p className="text-xs text-slate-500">{selectedWarehouse.type} &nbsp;·&nbsp; Manager: {selectedWarehouse.managerName}</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={20} />
                </button>
              </div>

              {/* Inventory Table */}
              <div className="space-y-3">
                <h4 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Boxes size={18} className="text-emerald-500" />
                  <span>Stored Products Inventory ({warehouseInventory.length} items)</span>
                </h4>

                {inventoryLoading ? (
                  <div className="h-32 bg-slate-100 rounded-2xl animate-pulse" />
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">
                          <th className="py-3 px-4">SKU</th>
                          <th className="py-3 px-4">Product Name</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4 text-center">Current Stock</th>
                          <th className="py-3 px-4 text-center">Available Stock</th>
                          <th className="py-3 px-4 text-right">Inventory Value</th>
                          <th className="py-3 px-4 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {warehouseInventory.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4 font-mono font-bold text-slate-900">{item.sku}</td>
                            <td className="py-3 px-4 font-extrabold text-slate-900">{item.name}</td>
                            <td className="py-3 px-4 text-slate-600">{item.category}</td>
                            <td className="py-3 px-4 text-center font-mono font-extrabold text-slate-900">{item.currentStock} {item.unit}</td>
                            <td className="py-3 px-4 text-center font-mono text-slate-700">{item.availableStock}</td>
                            <td className="py-3 px-4 text-right font-mono font-bold text-emerald-600">{currencySymbol}{item.inventoryValue.toFixed(2)}</td>
                            <td className="py-3 px-4 text-right">
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                item.stockStatus === "Healthy" ? "bg-emerald-100 text-emerald-800" :
                                item.stockStatus === "Low Stock" ? "bg-amber-100 text-amber-800" : "bg-rose-100 text-rose-800"
                              }`}>
                                {item.stockStatus}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {warehouseInventory.length === 0 && (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-slate-400">
                              <Boxes size={32} className="mx-auto mb-2 text-slate-300" />
                              <p className="text-xs font-semibold">No stock items currently stored in this warehouse.</p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-3">
                <button
                  onClick={() => setActiveModal(null)}
                  className="px-5 py-2 bg-slate-900 text-white text-xs font-black rounded-xl"
                >
                  Close Window
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── SOFT DELETE CONFIRMATION MODAL ─────────────────────────────────── */}
        {activeModal === "deleteConfirm" && selectedWarehouse && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 mx-auto flex items-center justify-center font-bold">
                <Trash2 size={24} />
              </div>
              <h3 className="font-extrabold text-base text-slate-900">Deactivate Warehouse?</h3>
              <p className="text-xs text-slate-600">
                Are you sure you want to deactivate <strong>"{selectedWarehouse.name}"</strong> (Code: {selectedWarehouse.code})? Its status will be changed to <strong>Inactive</strong>.
              </p>
              <div className="flex justify-center gap-3 pt-2">
                <button
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteConfirm}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl shadow-md cursor-pointer"
                >
                  Confirm Deactivation
                </button>
              </div>
            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
