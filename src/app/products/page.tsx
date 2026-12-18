"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard, CanDo } from "@/components/PermissionGuard";
import ProductBarcodesPanel from "@/components/products/ProductBarcodesPanel";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  Plus,
  Search,
  Download,
  Upload,
  Eye,
  Edit2,
  Trash2,
  SlidersHorizontal,
  X,
  Calendar,
  Warehouse,
  AlertTriangle,
  CheckCircle,
  RefreshCw,
  FileSpreadsheet,
  PackageOpen,
  TrendingDown,
  Clock,
  Boxes,
  ChevronDown,
  Layers,
  Info,
  Barcode,
  Printer,
  Image as ImageIcon,
  CheckCircle2,
  FileText,
  Building2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Check,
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

interface ProductItem {
  id: string;
  name: string;
  description?: string;
  sku: string;
  barcode: string;
  manufacturerBarcode?: string;
  internalBarcode?: string;
  barcodeType?: string;
  barcodeSource?: string;
  qrCode?: string;
  brand: string;
  category: string;
  categoryId?: string;
  warehouseId?: string;
  warehouseName?: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  taxPercentage: number;
  discountPercentage: number;
  openingStock: number;
  currentStock: number;
  reservedStock: number;
  availableStock: number;
  stock: number;
  minStock: number;
  reorderLevel: number;
  maximumStock: number;
  status: string;
  imageUrl?: string;
  hsnCode?: string;
  weight?: string;
  dimensions?: string;
  createdAt: string;
  updatedAt: string;
}

export default function ProductsPage() {
  return (
    <PermissionGuard permission="products.view">
      <ProductsPageContent />
    </PermissionGuard>
  );
}

function ProductsPageContent() {
  const { can } = useCurrentUser();
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [totalProductsCount, setTotalProductsCount] = useState<number>(0);
  const [categoriesList, setCategoriesList] = useState<string[]>([]);
  const [warehousesList, setWarehousesList] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Toast notification state
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Search, Filter, Sort & Pagination State
  const [searchQuery, setSearchQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("All");
  const [filterWarehouse, setFilterWarehouse] = useState("All");
  const [filterBrand, setFilterBrand] = useState("All");
  const [filterStatus, setFilterStatus] = useState("All");
  const [quickFilter, setQuickFilter] = useState<"all" | "low" | "out">("all");

  const [sortBy, setSortBy] = useState<"name" | "sku" | "stock" | "sellingPrice" | "createdAt">("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());

  // Modal States
  const [activeModal, setActiveModal] = useState<"create" | "edit" | "view" | "import" | "barcode" | "deleteConfirm" | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductItem | null>(null);

  // Form Input States
  const [formName, setFormName] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formSku, setFormSku] = useState("");
  const [formBarcode, setFormBarcode] = useState("");
  const [hasManufacturerBarcode, setHasManufacturerBarcode] = useState<boolean>(true);
  const [formManufacturerBarcode, setFormManufacturerBarcode] = useState("");
  const [formInternalBarcode, setFormInternalBarcode] = useState("");
  const [formBarcodeType, setFormBarcodeType] = useState("Code128");
  const [formBarcodeSource, setFormBarcodeSource] = useState("Manufacturer");
  const [formCategory, setFormCategory] = useState("");
  const [formWarehouse, setFormWarehouse] = useState("");
  const [formBrand, setFormBrand] = useState("");
  const [formUnit, setFormUnit] = useState("Piece");
  const [formPurchasePrice, setFormPurchasePrice] = useState("");
  const [formSellingPrice, setFormSellingPrice] = useState("");
  const [formMrp, setFormMrp] = useState("");
  const [formTaxPercentage, setFormTaxPercentage] = useState("18");
  const [formDiscountPercentage, setFormDiscountPercentage] = useState("0");
  const [formOpeningStock, setFormOpeningStock] = useState("0");
  const [formMinStock, setFormMinStock] = useState("10");
  const [formReorderLevel, setFormReorderLevel] = useState("10");
  const [formMaxStock, setFormMaxStock] = useState("100");
  const [formStatus, setFormStatus] = useState("Active");
  const [formImageUrl, setFormImageUrl] = useState("");
  const [formHsnCode, setFormHsnCode] = useState("");

  // Import File & Data state
  const [importJsonText, setImportJsonText] = useState("");
  const [importResult, setImportResult] = useState<{ importedCount: number; updatedCount: number; errors: string[] } | null>(null);
  const [importing, setImporting] = useState(false);

  // Barcode Print Data
  const [barcodePrintData, setBarcodePrintData] = useState<any>(null);

  const currencySymbol = getCurrencySymbol();

  // Fetch Products API
  const fetchProducts = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (filterCategory !== "All") params.append("category", filterCategory);
      if (filterWarehouse !== "All") params.append("warehouse", filterWarehouse);
      if (filterBrand !== "All") params.append("brand", filterBrand);
      if (filterStatus !== "All") params.append("status", filterStatus);
      if (quickFilter === "low") params.append("lowStock", "true");
      if (quickFilter === "out") params.append("outOfStock", "true");

      params.append("sortBy", sortBy);
      params.append("sortOrder", sortOrder);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/products?${params}`);
      if (!res.ok) {
        if (res.status === 403) throw new Error("Access Denied: You do not have permission to view Products.");
        throw new Error(`Failed to fetch products (HTTP ${res.status})`);
      }
      const json = await res.json();
      const productsList: ProductItem[] = Array.isArray(json) ? json : (json.products || []);
      const totalCount = Array.isArray(json) ? json.length : (json.totalCount || json.total || productsList.length);

      setProducts(productsList);
      setTotalProductsCount(totalCount);

      console.log(`[Products UI] Total products returned by API: ${productsList.length}`);
      console.log(`[Products UI] Total products displayed in UI: ${productsList.length}`);
    } catch (err: any) {
      console.error("Fetch Products Error:", err);
      setError(err?.message || "Failed to load product catalog");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [searchQuery, filterCategory, filterWarehouse, filterBrand, filterStatus, quickFilter, sortBy, sortOrder, currentPage, pageSize]);

  // Fetch categories & warehouses list
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [catRes, whRes] = await Promise.all([
          fetch("/api/categories?status=Active"),
          fetch("/api/warehouses"),
        ]);
        if (catRes.ok) {
          const cats = await catRes.json();
          setCategoriesList(cats.map((c: any) => c.name));
        }
        if (whRes.ok) {
          const whs = await whRes.json();
          setWarehousesList(whs.map((w: any) => ({ id: w.id, name: w.name })));
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  // Brands derive from loaded products
  const uniqueBrands = useMemo(() => {
    const bSet = new Set(products.map((p) => p.brand || "Generic"));
    return ["All", ...Array.from(bSet)];
  }, [products]);

  // Reset form inputs
  const resetForm = () => {
    setFormName("");
    setFormDescription("");
    setFormSku("");
    setFormBarcode("");
    setFormCategory(categoriesList[0] || "General");
    setFormWarehouse(warehousesList[0]?.id || "");
    setFormBrand("Generic");
    setFormUnit("Piece");
    setFormPurchasePrice("");
    setFormSellingPrice("");
    setFormMrp("");
    setFormTaxPercentage("18");
    setFormDiscountPercentage("0");
    setFormOpeningStock("0");
    setFormMinStock("10");
    setFormReorderLevel("10");
    setFormMaxStock("100");
    setFormStatus("Active");
    setFormImageUrl("");
    setFormHsnCode("");
    setHasManufacturerBarcode(true);
    setFormManufacturerBarcode("");
    setFormInternalBarcode("");
    setFormBarcodeType("Code128");
    setFormBarcodeSource("Manufacturer");
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    resetForm();
    setActiveModal("create");
  };

  // Open Edit Modal
  const handleOpenEdit = (p: ProductItem) => {
    setSelectedProduct(p);
    setFormName(p.name);
    setFormDescription(p.description || "");
    setFormSku(p.sku);
    setFormBarcode(p.barcode || "");
    setHasManufacturerBarcode(!!p.manufacturerBarcode);
    setFormManufacturerBarcode(p.manufacturerBarcode || "");
    setFormInternalBarcode(p.internalBarcode || p.barcode || "");
    setFormBarcodeSource(p.barcodeSource || (p.manufacturerBarcode ? "Manufacturer" : "BillMaster"));
    setFormBarcodeType(p.barcodeType || "Code128");
    setFormCategory(p.category);
    setFormWarehouse(p.warehouseId || "");
    setFormBrand(p.brand || "Generic");
    setFormUnit(p.unit);
    setFormPurchasePrice(String(p.purchasePrice));
    setFormSellingPrice(String(p.sellingPrice));
    setFormMrp(p.mrp ? String(p.mrp) : "");
    setFormTaxPercentage(String(p.taxPercentage || 0));
    setFormDiscountPercentage(String(p.discountPercentage || 0));
    setFormMinStock(String(p.minStock));
    setFormReorderLevel(String(p.reorderLevel));
    setFormMaxStock(String(p.maximumStock));
    setFormStatus(p.status);
    setFormImageUrl(p.imageUrl || "");
    setFormHsnCode(p.hsnCode || "");
    setActiveModal("edit");
  };

  // Submit Create Product
  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const purchasePrice = parseFloat(formPurchasePrice);
    const sellingPrice = parseFloat(formSellingPrice);
    const mrp = formMrp ? parseFloat(formMrp) : undefined;

    if (!formName.trim()) return triggerToast("Product Name is required", "error");
    if (mrp !== undefined && mrp < sellingPrice) return triggerToast("Selling Price cannot be more than the MRP", "error");
    if (isNaN(purchasePrice) || purchasePrice < 0) return triggerToast("Purchase Price must be a valid number", "error");
    if (isNaN(sellingPrice) || sellingPrice < 0) return triggerToast("Selling Price must be a valid number", "error");
    if (sellingPrice < purchasePrice) return triggerToast("Selling Price must be greater than or equal to Purchase Price", "error");

    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName.trim(),
          description: formDescription.trim() || undefined,
          sku: formSku.trim() || undefined,
          barcode: hasManufacturerBarcode ? formManufacturerBarcode.trim() : formInternalBarcode.trim(),
          manufacturerBarcode: hasManufacturerBarcode ? formManufacturerBarcode.trim() : undefined,
          internalBarcode: !hasManufacturerBarcode ? formInternalBarcode.trim() : undefined,
          barcodeSource: hasManufacturerBarcode ? "Manufacturer" : "BillMaster",
          barcodeType: formBarcodeType,
          category: formCategory,
          warehouseId: formWarehouse || undefined,
          brand: formBrand.trim() || "Generic",
          unit: formUnit,
          purchasePrice,
          sellingPrice,
          mrp,
          taxPercentage: parseFloat(formTaxPercentage) || 0,
          discountPercentage: parseFloat(formDiscountPercentage) || 0,
          openingStock: parseInt(formOpeningStock, 10) || 0,
          minStock: parseInt(formMinStock, 10) || 10,
          reorderLevel: parseInt(formReorderLevel, 10) || 10,
          maximumStock: parseInt(formMaxStock, 10) || 100,
          status: formStatus,
          imageUrl: formImageUrl.trim() || undefined,
          hsnCode: formHsnCode.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create product");
      }

      triggerToast("Product created successfully with hybrid barcode!", "success");
      setActiveModal(null);
      await fetchProducts();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Submit Edit Product
  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) return;

    const purchasePrice = parseFloat(formPurchasePrice);
    const sellingPrice = parseFloat(formSellingPrice);
    const mrp = formMrp ? parseFloat(formMrp) : undefined;

    if (!formName.trim()) return triggerToast("Product Name is required", "error");
    if (sellingPrice < purchasePrice) return triggerToast("Selling Price cannot be less than Purchase Price", "error");
    if (mrp !== undefined && mrp < sellingPrice) return triggerToast("MRP cannot be less than Selling Price", "error");

    try {
      const res = await fetch(`/api/products/${selectedProduct.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formName,
          description: formDescription,
          sku: formSku,
          barcode: formBarcode,
          category: formCategory,
          warehouseId: formWarehouse || undefined,
          brand: formBrand,
          unit: formUnit,
          purchasePrice,
          sellingPrice,
          mrp,
          taxPercentage: parseFloat(formTaxPercentage) || 0,
          discountPercentage: parseFloat(formDiscountPercentage) || 0,
          minStock: parseInt(formMinStock, 10) || 10,
          reorderLevel: parseInt(formReorderLevel, 10) || 10,
          maximumStock: parseInt(formMaxStock, 10) || 100,
          status: formStatus,
          imageUrl: formImageUrl || undefined,
          hsnCode: formHsnCode || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to update product");
      }

      triggerToast(`Product "${formName}" updated successfully!`, "success");
      setActiveModal(null);
      fetchProducts();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Handle Soft Delete Product
  const handleDeleteConfirm = async () => {
    if (!selectedProduct) return;
    try {
      const res = await fetch(`/api/products/${selectedProduct.id}`, { method: "DELETE" });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete product");
      }
      triggerToast(`Product "${selectedProduct.name}" soft-deleted successfully`, "info");
      setActiveModal(null);
      fetchProducts();
    } catch (err: any) {
      triggerToast(err.message, "error");
    }
  };

  // Handle Export CSV
  const handleExportCsv = () => {
    window.open("/api/products/export?format=csv", "_blank");
    triggerToast("Exporting products to CSV...", "info");
  };

  // Handle Barcode Modal Open
  const handleOpenBarcode = async (p: ProductItem) => {
    setSelectedProduct(p);
    try {
      const res = await fetch(`/api/products/barcode/${p.id}`);
      if (res.ok) {
        const data = await res.json();
        setBarcodePrintData(data);
        setActiveModal("barcode");
      }
    } catch (err) {
      triggerToast("Failed to generate barcode print data", "error");
    }
  };

  // Handle Bulk Import Submit
  const handleImportSubmit = async () => {
    if (!importJsonText.trim()) return triggerToast("Please paste CSV or JSON product rows to import", "error");
    setImporting(true);
    try {
      let rows: any[] = [];
      try {
        rows = JSON.parse(importJsonText);
      } catch (e) {
        // Parse CSV text
        const lines = importJsonText.trim().split("\n");
        if (lines.length < 2) throw new Error("Invalid CSV format. Header + data row required.");
        const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
        for (let i = 1; i < lines.length; i++) {
          const vals = lines[i].split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
          const rowObj: any = {};
          headers.forEach((h, idx) => {
            rowObj[h] = vals[idx] || "";
          });
          rows.push(rowObj);
        }
      }

      const res = await fetch("/api/products/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");

      setImportResult({
        importedCount: data.importedCount,
        updatedCount: data.updatedCount,
        errors: data.errors || [],
      });
      triggerToast(`Import complete: ${data.importedCount} created, ${data.updatedCount} updated.`, "success");
      fetchProducts();
    } catch (err: any) {
      triggerToast(err.message, "error");
    } finally {
      setImporting(false);
    }
  };

  const hasActiveFilters =
    searchQuery !== "" ||
    filterCategory !== "All" ||
    filterWarehouse !== "All" ||
    filterBrand !== "All" ||
    filterStatus !== "All" ||
    quickFilter !== "all";

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Product Inventory Management" subtitle={<>Manage SKUs, barcodes, pricing, stock levels &amp; warehouses</>}>
          <button
              onClick={() => { setActiveModal("import"); setImportResult(null); setImportJsonText(""); }}
              className="h-9 px-3.5 bg-white hover:bg-slate-50 text-[#1c2238] rounded-[10px] text-[12.5px] font-semibold flex items-center gap-2 transition-colors border border-slate-200 cursor-pointer"
            >
              <Upload size={14} />
              <span>Import CSV</span>
            </button>
          <button
              onClick={handleExportCsv}
              className="h-9 px-3.5 bg-white hover:bg-slate-50 text-[#1c2238] rounded-[10px] text-[12.5px] font-semibold flex items-center gap-2 transition-colors border border-slate-200 cursor-pointer"
            >
              <Download size={14} />
              <span>Export CSV</span>
            </button>
          <CanDo permission="products.create">
              <button
                onClick={handleOpenCreate}
                className="h-9 px-4 bg-brand hover:bg-brand-hover text-white rounded-[10px] text-[12.5px] font-semibold flex items-center gap-2 shadow-sm shadow-brand/30 transition-colors cursor-pointer"
              >
                <Plus size={15} />
                <span>New Product</span>
              </button>
            </CanDo>
        </PageHeader>
        <div className="bm-page-body">
        
        {/* Toast Notification */}
        {toast && (
          <div
            role="status"
            className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-white border border-slate-200 shadow-lg text-[12.5px] font-semibold text-[#1c2238] flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2"
          >
            <span className={`w-2 h-2 rounded-full ${toast.type === "success" ? "bg-emerald-500" : toast.type === "error" ? "bg-rose-500" : "bg-brand"}`} />
            <span>{toast.message}</span>
          </div>
        )}


        {/* Error Alert State */}
        {error && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-800 flex items-start gap-4 shadow-sm animate-in fade-in">
            <AlertCircle size={24} className="text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h3 className="font-extrabold text-sm text-rose-900">Catalog Loading Error</h3>
              <p className="text-xs text-rose-700 mt-1">{error}</p>
            </div>
            <button
              onClick={fetchProducts}
              className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Summary Cards (same numbers as before: counts come from the rows loaded on this page) */}
        {(() => {
          const lowCount = products.filter((p) => p.currentStock <= p.minStock && p.currentStock > 0).length;
          const outCount = products.filter((p) => p.currentStock <= 0).length;
          const stockValue = products.reduce((sum, p) => sum + p.purchasePrice * p.currentStock, 0);
          const cards: {
            key: string;
            label: string;
            value: React.ReactNode;
            hint: string;
            hintClass: string;
            scope: string;
            icon: React.ReactNode;
            active?: boolean;
            onClick?: () => void;
          }[] = [
            { key: "all", label: "Total Products", value: totalProductsCount, hint: "Products listed", hintClass: "text-emerald-600", scope: "On this page", icon: <Boxes size={15} />, active: quickFilter === "all", onClick: () => setQuickFilter("all") },
            { key: "low", label: "Low Stock", value: lowCount, hint: "Needs reorder", hintClass: "text-amber-600", scope: "On this page", icon: <AlertTriangle size={15} />, active: quickFilter === "low", onClick: () => setQuickFilter("low") },
            { key: "out", label: "Out of Stock", value: outCount, hint: "No stock left", hintClass: "text-rose-600", scope: "On this page", icon: <AlertCircle size={15} />, active: quickFilter === "out", onClick: () => setQuickFilter("out") },
            { key: "value", label: "Stock Value", value: <>{currencySymbol}{stockValue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</>, hint: "At purchase price", hintClass: "text-emerald-600", scope: "On this page", icon: <Layers size={15} /> },
          ];
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {cards.map((c) => {
                const inner = (
                  <>
                    <div className="flex items-center gap-2 px-2 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      <span className="text-slate-400">{c.icon}</span>
                      {c.label}
                    </div>
                    <div className="rounded-[10px] bg-slate-50 px-3 py-2.5">
                      <div className="text-[26px] leading-tight font-semibold text-[#1c2238]">{c.value}</div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                        <span className={`font-semibold ${c.hintClass}`}>{c.hint}</span>
                        <span>{c.scope}</span>
                      </div>
                    </div>
                  </>
                );
                const base = "text-left rounded-[14px] border bg-white p-2 shadow-xs transition-colors";
                return c.onClick ? (
                  <button
                    key={c.key}
                    type="button"
                    onClick={c.onClick}
                    aria-pressed={c.active}
                    className={`${base} cursor-pointer ${c.active ? "border-brand/40 ring-4 ring-brand/10" : "border-slate-200 hover:border-slate-300"}`}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={c.key} className={`${base} border-slate-200`}>{inner}</div>
                );
              })}
            </div>
          );
        })()}

        {/* Filter Controls Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[300px]">
            <Search className="absolute left-3 top-[11px] text-slate-400" size={14} />
            <input
              type="text"
              placeholder="Search by name, SKU or barcode"
              aria-label="Search products"
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              className="w-full h-9 pl-9 pr-3 bg-white border border-slate-200 rounded-[10px] text-[12.5px] text-[#1c2238] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand"
            />
          </div>

          <select
            value={filterCategory}
            aria-label="Filter by category"
            onChange={(e) => { setFilterCategory(e.target.value); setCurrentPage(1); }}
            className="h-9 px-2.5 bg-white border border-slate-200 rounded-[10px] text-[12.5px] font-semibold text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand/40 cursor-pointer"
          >
            <option value="All">Category</option>
            {categoriesList.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            value={filterWarehouse}
            aria-label="Filter by warehouse"
            onChange={(e) => { setFilterWarehouse(e.target.value); setCurrentPage(1); }}
            className="h-9 px-2.5 bg-white border border-slate-200 rounded-[10px] text-[12.5px] font-semibold text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand/40 cursor-pointer"
          >
            <option value="All">Warehouse</option>
            {warehousesList.map((w) => (
              <option key={w.id} value={w.name}>{w.name}</option>
            ))}
          </select>

          <div className="flex-1" />

          <div role="tablist" aria-label="Status filter" className="flex rounded-[10px] border border-slate-200 bg-white p-[3px]">
            {(["All", "Active", "Inactive"] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={filterStatus === s}
                onClick={() => { setFilterStatus(s); setCurrentPage(1); }}
                className={`px-3.5 py-1 rounded-[7px] text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  filterStatus === s ? "bg-brand/10 text-brand" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Loading Skeletons */}
        {loading && products.length === 0 && (
          <div className="bg-white rounded-[14px] border border-slate-200 overflow-hidden" aria-busy="true" aria-label="Loading products">
            <div className="h-11 border-b border-slate-200 bg-white" />
            <div className="p-4 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-[34px] h-[34px] rounded-lg bg-slate-100 animate-pulse" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3 w-1/3 bg-slate-100 rounded animate-pulse" />
                    <div className="h-2.5 w-1/5 bg-slate-100 rounded animate-pulse" />
                  </div>
                  <div className="h-3 w-20 bg-slate-100 rounded animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Product Catalog Table */}
        {(products.length > 0 || !loading) && (
          <div className={`bg-white rounded-[14px] border border-slate-200 overflow-hidden transition-opacity ${loading ? "opacity-60" : ""}`}>
            <div className="overflow-auto max-h-[65vh] min-h-[180px]">
              <table className="w-full text-left border-collapse text-[12.5px]">
                <thead>
                  <tr className="text-[12px] font-semibold text-slate-500">
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5 w-10">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={products.length > 0 && selectedRowIds.size === products.length}
                        aria-label="Select all products on this page"
                        onClick={() =>
                          setSelectedRowIds((prev) =>
                            prev.size === products.length ? new Set() : new Set(products.map((p) => p.id))
                          )
                        }
                        className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${
                          selectedRowIds.size === products.length && products.length > 0 ? "bg-brand border-brand" : "border-slate-300 bg-white hover:border-slate-400"
                        }`}
                      >
                        {selectedRowIds.size === products.length && products.length > 0 && <Check size={11} className="text-white" strokeWidth={3} />}
                      </button>
                    </th>
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5">Product</th>
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5">SKU &amp; Barcode</th>
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5">Price</th>
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5">Stock</th>
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5">Status</th>
                    <th className="sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {products.map((p) => {
                    const isLow = p.currentStock <= p.minStock && p.currentStock > 0;
                    const isOut = p.currentStock <= 0;

                    const stockPct = Math.min(100, Math.round((p.currentStock / (p.maximumStock || p.minStock * 4 || 50)) * 100));
                    const isChecked = selectedRowIds.has(p.id);

                    const isActive = p.status === "Active";
                    const statusLabel = isOut ? "Out of Stock" : !isActive ? p.status : isLow ? "Low Stock" : p.status;
                    const statusTone = isOut
                      ? "bg-rose-50 text-rose-700"
                      : !isActive
                      ? "bg-slate-100 text-slate-600"
                      : isLow
                      ? "bg-amber-50 text-amber-700"
                      : "bg-emerald-50 text-emerald-700";

                    return (
                      <tr key={p.id} className={`transition-colors hover:bg-slate-50/80 ${isChecked ? "bg-brand/5" : ""}`}>
                        {/* Select */}
                        <td className="py-2.5 px-3.5">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={isChecked}
                            aria-label={`Select ${p.name}`}
                            onClick={() =>
                              setSelectedRowIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(p.id)) next.delete(p.id); else next.add(p.id);
                                return next;
                              })
                            }
                            className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-colors ${isChecked ? "bg-brand border-brand" : "border-slate-300 bg-white hover:border-slate-400"}`}
                          >
                            {isChecked && <Check size={11} className="text-white" strokeWidth={3} />}
                          </button>
                        </td>

                        {/* Product (thumbnail, name, category and brand) */}
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center gap-2.5">
                            {p.imageUrl ? (
                              <img src={p.imageUrl} alt={p.name} className="w-[34px] h-[34px] rounded-lg object-cover border border-slate-200 shrink-0" />
                            ) : (
                              <div className="w-[34px] h-[34px] rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 border border-slate-200 shrink-0">
                                <ImageIcon size={15} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-semibold text-[#1c2238] truncate max-w-[260px]">{p.name}</div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                                {p.category || "—"} · {p.brand || "Generic"}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* SKU & Barcode */}
                        <td className="py-2.5 px-3.5">
                          <div className="font-mono text-[12px] font-semibold text-[#1c2238]">{p.sku}</div>
                          <div className="font-mono text-[11px] text-slate-500">{p.barcode || "No barcode"}</div>
                        </td>

                        {/* Price */}
                        <td className="py-2.5 px-3.5 font-semibold text-[#1c2238] tabular-nums">
                          {currencySymbol}{p.sellingPrice.toFixed(2)}
                        </td>

                        {/* Stock Level */}
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center">
                            <span className="w-14 h-[5px] rounded-full bg-slate-100 overflow-hidden inline-block mr-2">
                              <span
                                className={`block h-full rounded-full ${isOut ? "bg-rose-500" : isLow ? "bg-amber-500" : "bg-emerald-500"}`}
                                style={{ width: `${isOut ? 0 : Math.max(stockPct, 4)}%` }}
                              />
                            </span>
                            <span className="font-semibold text-[#1c2238] tabular-nums">{p.currentStock}</span>
                            <span className="ml-1 text-[11px] text-slate-500">{p.unit}</span>
                          </div>
                        </td>

                        {/* Status */}
                        <td className="py-2.5 px-3.5">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold ${statusTone}`}>
                            <span className="w-1.5 h-1.5 rounded-full bg-current" />
                            {statusLabel}
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="py-2.5 px-3.5 text-right">
                          <div className="flex items-center justify-end gap-0.5">
                            <button
                              onClick={() => handleOpenBarcode(p)}
                              aria-label="Print barcode label"
                              className="group relative p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                              <Barcode size={15} />
                              <span className="pointer-events-none absolute -top-8 right-0 z-20 hidden whitespace-nowrap rounded-md bg-[#1c2238] px-2 py-1 text-[11px] font-semibold text-white group-hover:block group-focus-visible:block">Print barcode label</span>
                            </button>

                            <CanDo permission="products.edit">
                              <button
                                onClick={() => handleOpenEdit(p)}
                                aria-label="Edit product"
                                className="group relative p-1.5 hover:bg-slate-100 text-slate-500 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                              >
                                <Edit2 size={15} />
                                <span className="pointer-events-none absolute -top-8 right-0 z-20 hidden whitespace-nowrap rounded-md bg-[#1c2238] px-2 py-1 text-[11px] font-semibold text-white group-hover:block group-focus-visible:block">Edit product</span>
                              </button>
                            </CanDo>

                            <CanDo permission="products.delete">
                              <button
                                onClick={() => { setSelectedProduct(p); setActiveModal("deleteConfirm"); }}
                                aria-label="Delete product"
                                className="group relative p-1.5 hover:bg-rose-50 text-slate-500 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                              >
                                <Trash2 size={15} />
                                <span className="pointer-events-none absolute -top-8 right-0 z-20 hidden whitespace-nowrap rounded-md bg-[#1c2238] px-2 py-1 text-[11px] font-semibold text-white group-hover:block group-focus-visible:block">Delete product</span>
                              </button>
                            </CanDo>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {products.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-14 text-center">
                        <PackageOpen className="mx-auto mb-2 text-slate-300" size={36} />
                        <p className="text-[13px] font-semibold text-slate-700">No products found</p>
                        <p className="text-[12px] text-slate-500 mt-1">
                          {hasActiveFilters ? "No products match the selected search and filters." : "Add your first product to get started."}
                        </p>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery("");
                              setFilterCategory("All");
                              setFilterWarehouse("All");
                              setFilterBrand("All");
                              setFilterStatus("All");
                              setQuickFilter("all");
                              setCurrentPage(1);
                            }}
                            className="mt-3 h-8 px-3 rounded-[10px] border border-slate-200 bg-white text-[12px] font-semibold text-brand hover:bg-brand/5 cursor-pointer"
                          >
                            Clear filters
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-200 text-[12px] font-medium text-slate-500">
              <span>
                {products.length === 0
                  ? "No products to show"
                  : `Showing ${(currentPage - 1) * pageSize + 1}–${(currentPage - 1) * pageSize + products.length} products`}
              </span>

              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2">
                  <span>Rows per page</span>
                  <select
                    value={pageSize}
                    onChange={(e) => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
                    className="h-[30px] px-2 bg-white border border-slate-200 rounded-lg text-[12px] font-semibold text-[#1c2238] focus:outline-none focus:ring-2 focus:ring-brand/40 cursor-pointer"
                  >
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                    <option value={100}>100</option>
                  </select>
                </label>
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1}
                  className="h-[30px] px-2.5 bg-white border border-slate-200 rounded-lg text-[#1c2238] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer hover:bg-slate-50"
                >
                  <ChevronLeft size={13} /> Previous
                </button>
                <span className="min-w-[30px] h-[30px] px-2 grid place-items-center rounded-lg bg-brand text-white font-bold">{currentPage}</span>
                <button
                  onClick={() => setCurrentPage((p) => p + 1)}
                  disabled={products.length < pageSize}
                  className="h-[30px] px-2.5 bg-white border border-slate-200 rounded-lg text-[#1c2238] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer hover:bg-slate-50"
                >
                  Next <ChevronRight size={13} />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Selection bar (shown when rows are ticked) */}
        {selectedRowIds.size > 0 && (
          <div
            role="status"
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white pl-4 pr-2 py-2 shadow-xl"
          >
            <span className="text-[12.5px] font-semibold text-[#1c2238]">{selectedRowIds.size} Selected</span>
            <button
              type="button"
              onClick={() => setSelectedRowIds(new Set())}
              aria-label="Clear selection"
              className="w-7 h-7 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
        )}

        {/* ── CREATE / EDIT PRODUCT MODAL ─────────────────────────────────────── */}
        {(activeModal === "create" || activeModal === "edit") && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
              {/* Header */}
              <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
                <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                  <Boxes size={20} className="text-emerald-600" />
                  <span>{activeModal === "create" ? "Create ERP Product Record" : `Edit Product: ${selectedProduct?.name}`}</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {/* Form Body */}
              <form onSubmit={activeModal === "create" ? handleCreateSubmit : handleEditSubmit} className="p-6 space-y-4 overflow-y-auto flex-1">
                
                {activeModal === "edit" && (
                  <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-amber-800 text-xs font-semibold flex items-center gap-2">
                    <Info size={16} className="text-amber-600 shrink-0" />
                    <span>Direct editing of Current Stock is prohibited. Stock updates occur automatically via Purchases, POS Sales, Transfers, or Adjustments.</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Name */}
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Product Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ultra HD LED Smart TV 55 inch"
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* SKU */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">SKU (Auto-generated if empty)</label>
                    <input
                      type="text"
                      placeholder="Leave blank to auto-generate"
                      value={formSku}
                      onChange={(e) => setFormSku(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Hybrid Barcode Management */}
                  <div className="col-span-1 sm:col-span-2 bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                    <label className="block text-[11px] font-black uppercase text-slate-800 flex items-center gap-1.5">
                      <Barcode size={15} className="text-emerald-600" />
                      <span>Barcode & QR Identification</span>
                    </label>

                    <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                      <span className="text-slate-600">Does this product already have a manufacturer barcode?</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="mfgBarcodeToggle"
                            checked={hasManufacturerBarcode}
                            onChange={() => {
                              setHasManufacturerBarcode(true);
                              setFormBarcodeSource("Manufacturer");
                            }}
                            className="text-emerald-600 focus:ring-violet-500 cursor-pointer"
                          />
                          <span className="text-slate-800">YES (Manufacturer)</span>
                        </label>

                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="mfgBarcodeToggle"
                            checked={!hasManufacturerBarcode}
                            onChange={() => {
                              setHasManufacturerBarcode(false);
                              setFormBarcodeSource("BillMaster");
                            }}
                            className="text-emerald-600 focus:ring-violet-500 cursor-pointer"
                          />
                          <span className="text-slate-800">NO (BillMaster Internal)</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {hasManufacturerBarcode ? (
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Manufacturer Barcode (EAN-13 / UPC) *</label>
                          <input
                            type="text"
                            placeholder="Enter Manufacturer EAN/UPC"
                            value={formManufacturerBarcode}
                            onChange={(e) => setFormManufacturerBarcode(e.target.value)}
                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Internal BillMaster Barcode</label>
                          <input
                            type="text"
                            placeholder="Leave blank to auto-generate (BM-XXXXXX)"
                            value={formInternalBarcode}
                            onChange={(e) => setFormInternalBarcode(e.target.value)}
                            className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Symbology / Barcode Type</label>
                        <select
                          value={formBarcodeType}
                          onChange={(e) => setFormBarcodeType(e.target.value)}
                          className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                        >
                          <option value="Code128">Code128 (Default Internal)</option>
                          <option value="EAN13">EAN-13 (Standard Retail)</option>
                          <option value="EAN8">EAN-8</option>
                          <option value="UPC-A">UPC-A</option>
                          <option value="UPC-E">UPC-E</option>
                          <option value="Code39">Code39</option>
                          <option value="QR">QR Code</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {activeModal === "edit" && selectedProduct && (
                    <ProductBarcodesPanel productId={selectedProduct.id} canEdit={!!can?.("products.edit")} />
                  )}

                  {/* Category */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Category *</label>
                    <input
                      type="text"
                      required
                      placeholder="Category Name"
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Warehouse */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Assigned Warehouse</label>
                    <select
                      value={formWarehouse}
                      onChange={(e) => setFormWarehouse(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-violet-500 cursor-pointer"
                    >
                      <option value="">Default Warehouse</option>
                      {warehousesList.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Purchase Price */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Purchase Price ({currencySymbol}) *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={formPurchasePrice}
                      onChange={(e) => setFormPurchasePrice(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Selling Price */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Selling Price ({currencySymbol}) *</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={formSellingPrice}
                      onChange={(e) => setFormSellingPrice(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* MRP */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">MRP ({currencySymbol})</label>
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Same as selling price if empty"
                      value={formMrp}
                      onChange={(e) => setFormMrp(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Opening Stock (Create only) */}
                  {activeModal === "create" && (
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Opening Stock Quantity</label>
                      <input
                        type="number"
                        placeholder="0"
                        value={formOpeningStock}
                        onChange={(e) => setFormOpeningStock(e.target.value)}
                        className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                      />
                    </div>
                  )}

                  {/* Minimum Stock Level */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Minimum Stock Limit</label>
                    <input
                      type="number"
                      placeholder="10"
                      value={formMinStock}
                      onChange={(e) => setFormMinStock(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Brand */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Brand</label>
                    <input
                      type="text"
                      placeholder="e.g. Samsung, LG, Generic"
                      value={formBrand}
                      onChange={(e) => setFormBrand(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-violet-500"
                    />
                  </div>

                  {/* Image URL */}
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-extrabold uppercase text-slate-600 mb-1">Product Image URL</label>
                    <input
                      type="url"
                      placeholder="https://images.unsplash.com/photo-..."
                      value={formImageUrl}
                      onChange={(e) => setFormImageUrl(e.target.value)}
                      className="w-full px-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-violet-500"
                    />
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
                    {activeModal === "create" ? "Save Product Record" : "Update Product Parameters"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── DELETE CONFIRMATION MODAL ───────────────────────────────────────── */}
        {activeModal === "deleteConfirm" && selectedProduct && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4 text-center">
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 mx-auto flex items-center justify-center font-bold">
                <Trash2 size={24} />
              </div>
              <h3 className="font-extrabold text-base text-slate-900">Soft Delete Product?</h3>
              <p className="text-xs text-slate-600">
                Are you sure you want to soft-delete <strong>"{selectedProduct.name}"</strong> (SKU: {selectedProduct.sku})? Its status will be set to <strong>Deleted</strong>.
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
                  Confirm Soft Delete
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── BARCODE PRINT MODAL ─────────────────────────────────────────────── */}
        {activeModal === "barcode" && barcodePrintData && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-100 p-6 space-y-4">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  <Barcode size={18} className="text-emerald-600" />
                  <span>Barcode Label Preview</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              {/* Label Preview Card */}
              <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center space-y-2 bg-slate-50">
                <span className="text-[10px] font-black uppercase text-slate-500">{barcodePrintData.storeName}</span>
                <h4 className="font-black text-sm text-slate-900">{barcodePrintData.name}</h4>
                <div className="font-mono text-xs font-bold text-emerald-700">{barcodePrintData.mrp > 0 ? `MRP: ${currencySymbol}${barcodePrintData.mrp.toFixed(2)} | ` : ""}Price: {currencySymbol}{barcodePrintData.sellingPrice.toFixed(2)}</div>
                
                {/* Simulated Barcode Lines */}
                <div className="py-2 bg-white px-4 rounded-xl border border-slate-200 inline-block mx-auto shadow-xs">
                  <div className="flex justify-center items-end gap-0.5 h-12 py-1">
                    {[3,1,2,1,4,1,2,3,1,2,1,4,1,3,2,1,3,1,2,4,1,2,1,3,2,1].map((w, idx) => (
                      <div key={idx} className="bg-slate-900 h-full" style={{ width: `${w * 2}px` }} />
                    ))}
                  </div>
                  <div className="font-mono text-[11px] font-black tracking-widest text-slate-800">{barcodePrintData.barcode}</div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => window.print()}
                  className="w-full py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <Printer size={16} />
                  <span>Print Barcode Label</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── IMPORT MODAL ────────────────────────────────────────────────────── */}
        {activeModal === "import" && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-100 p-6 space-y-4 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b pb-3 border-slate-100">
                <h3 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                  <Upload size={18} className="text-emerald-600" />
                  <span>Bulk Import Products (CSV / JSON)</span>
                </h3>
                <button onClick={() => setActiveModal(null)} className="p-1 text-slate-400 hover:text-slate-700">
                  <X size={18} />
                </button>
              </div>

              <p className="text-xs text-slate-600">
                Paste raw CSV text or JSON row array with headers: <code>SKU, Barcode, Name, Category, Warehouse, Purchase Price, Selling Price, Stock, Brand, Unit, Status</code>.
              </p>

              <textarea
                rows={8}
                placeholder={`name,sku,barcode,category,purchasePrice,sellingPrice,stock,brand\nWireless Mouse,SKU-009123,890123456001,Hardware,350,599,25,Logitech`}
                value={importJsonText}
                onChange={(e) => setImportJsonText(e.target.value)}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:ring-2 focus:ring-violet-500"
              />

              {importResult && (
                <div className="bg-slate-50 border border-slate-200 p-4 rounded-xl text-xs space-y-1">
                  <p className="font-bold text-slate-900">Import Results:</p>
                  <p className="text-emerald-700 font-semibold">✓ {importResult.importedCount} new products created</p>
                  <p className="text-blue-700 font-semibold">✓ {importResult.updatedCount} existing products updated</p>
                  {importResult.errors.length > 0 && (
                    <div className="mt-2 text-rose-600 space-y-0.5 max-h-24 overflow-y-auto">
                      <p className="font-bold">Errors encountered:</p>
                      {importResult.errors.map((err, i) => (
                        <p key={i} className="text-[11px]">• {err}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl"
                >
                  Close
                </button>
                <button
                  onClick={handleImportSubmit}
                  disabled={importing}
                  className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-black rounded-xl shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Upload size={14} />
                  <span>{importing ? "Processing Import..." : "Execute Bulk Import"}</span>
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
