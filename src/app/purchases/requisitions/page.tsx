"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  FileText,
  Plus,
  Search,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Send,
  Check,
  Ban,
  Trash2,
  Edit2,
  Eye,
  Printer,
  Download,
  Warehouse,
  Users,
  Building2,
  Calendar,
  X,
  SlidersHorizontal,
  Info,
  PackageCheck,
  Sparkles
} from "lucide-react";

interface PRItem {
  id?: string;
  productId: string;
  productName?: string;
  sku?: string;
  currentStock?: number;
  quantity: number;
  approvedQty?: number | null;
  expectedCost: number;
  unit?: string;
  taxPercent?: number;
  notes?: string;
}

interface PurchaseRequisition {
  id: string;
  prNumber: string;
  requestDate: string;
  expectedDate?: string | null;
  department?: string | null;
  priority: "Low" | "Normal" | "High" | "Urgent";
  status: "Draft" | "Submitted" | "Pending Approval" | "Approved" | "Rejected" | "Cancelled";
  remarks?: string | null;
  supplierId?: string | null;
  supplier?: { id: string; name: string; phone?: string } | null;
  warehouseId: string;
  warehouse: { id: string; name: string };
  requestedById: string;
  requestedBy: { id: string; name: string };
  items: any[];
  _count?: { items: number };
  approvals: { id: string; action: string; comments?: string; createdAt: string; user?: { name: string } }[];
  createdAt: string;
  updatedAt: string;
}

export default function PurchaseRequisitionsPage() {
  return (
    <PermissionGuard permission="products.view">
      <PurchaseRequisitionsContent />
    </PermissionGuard>
  );
}

function PurchaseRequisitionsContent() {
  // Data States
  const [requisitions, setRequisitions] = useState<PurchaseRequisition[]>([]);
  const [summaryStats, setSummaryStats] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    cancelled: 0,
    urgent: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Metadata States
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [productsList, setProductsList] = useState<{ id: string; name: string; sku: string; purchasePrice: number; unit: string; currentStock?: number }[]>([]);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [priorityFilter, setPriorityFilter] = useState("All");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"create" | "edit" | "view" | "delete" | "statusAction" | null>(null);
  const [selectedPR, setSelectedPR] = useState<PurchaseRequisition | null>(null);

  // Status action modal state (Approve/Reject/Cancel comments)
  const [actionType, setActionType] = useState<"submit" | "approve" | "reject" | "cancel" | null>(null);
  const [actionComments, setActionComments] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Toast State
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Form State
  const [formWarehouseId, setFormWarehouseId] = useState("");
  const [formSupplierId, setFormSupplierId] = useState("");
  const [formPriority, setFormPriority] = useState<"Low" | "Normal" | "High" | "Urgent">("Normal");
  const [formExpectedDate, setFormExpectedDate] = useState("");
  const [formDepartment, setFormDepartment] = useState("");
  const [formRemarks, setFormRemarks] = useState("");
  const [formItems, setFormItems] = useState<PRItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Fetch Requisitions API
  const fetchRequisitions = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (statusFilter !== "All") params.append("status", statusFilter);
      if (priorityFilter !== "All") params.append("priority", priorityFilter);
      if (warehouseFilter) params.append("warehouseId", warehouseFilter);
      if (supplierFilter) params.append("supplierId", supplierFilter);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/purchase-requests?${params}`);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const json = await res.json();

      setRequisitions(json.data || []);
      if (json.summaryStats) setSummaryStats(json.summaryStats);
    } catch (err: any) {
      console.error("Fetch Requisitions Error:", err);
      setError(err?.message || "Failed to load Purchase Requisitions");
    } finally {
      setLoading(false);
    }
  };

  // Load Metadata (Warehouses, Suppliers, Products)
  useEffect(() => {
    async function loadMetadata() {
      try {
        const [whRes, suppRes, prodRes] = await Promise.all([
          fetch("/api/warehouses"),
          fetch("/api/suppliers"),
          fetch("/api/products?limit=500"),
        ]);

        if (whRes.ok) {
          const whs = await whRes.json();
          setWarehouses(whs.map((w: any) => ({ id: w.id, name: w.name })));
        }
        if (suppRes.ok) {
          const supps = await suppRes.json();
          setSuppliers(Array.isArray(supps) ? supps.map((s: any) => ({ id: s.id, name: s.name })) : []);
        }
        if (prodRes.ok) {
          const prodsData = await prodRes.json();
          const pList = Array.isArray(prodsData) ? prodsData : (prodsData.products || []);
          setProductsList(pList.map((p: any) => ({
            id: p.id,
            name: p.name,
            sku: p.sku,
            purchasePrice: p.purchasePrice || 0,
            unit: p.unit || "Piece",
            currentStock: p.currentStock || p.stock || 0
          })));
        }
      } catch (err) {
        console.error("Metadata load error:", err);
      }
    }
    loadMetadata();
  }, []);

  useEffect(() => {
    fetchRequisitions();
  }, [searchQuery, statusFilter, priorityFilter, warehouseFilter, supplierFilter, currentPage, pageSize]);

  // Form Item Management
  const handleAddItemRow = () => {
    if (productsList.length === 0) return triggerToast("No products available to select", "error");
    const firstProd = productsList[0];
    setFormItems(prev => [
      ...prev,
      {
        productId: firstProd.id,
        productName: firstProd.name,
        sku: firstProd.sku,
        currentStock: firstProd.currentStock || 0,
        quantity: 1,
        expectedCost: firstProd.purchasePrice || 0,
        unit: firstProd.unit || "Piece",
        taxPercent: 0,
        notes: ""
      }
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    setFormItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof PRItem, value: any) => {
    setFormItems(prev => {
      const updated = [...prev];
      const target = { ...updated[index] };

      if (field === "productId") {
        const found = productsList.find(p => p.id === value);
        if (found) {
          target.productId = found.id;
          target.productName = found.name;
          target.sku = found.sku;
          target.expectedCost = found.purchasePrice || 0;
          target.unit = found.unit || "Piece";
          target.currentStock = found.currentStock || 0;
        }
      } else if (field === "quantity") {
        target.quantity = Math.max(1, parseInt(value, 10) || 1);
      } else if (field === "expectedCost") {
        target.expectedCost = Math.max(0, parseFloat(value) || 0);
      } else {
        (target as any)[field] = value;
      }

      updated[index] = target;
      return updated;
    });
  };

  // Calculate Form Totals
  const formCalculated = useMemo(() => {
    const totalItems = formItems.length;
    const totalEstimatedCost = formItems.reduce((sum, item) => sum + (item.quantity * item.expectedCost), 0);
    return { totalItems, totalEstimatedCost };
  }, [formItems]);

  // Reset Form
  const resetForm = () => {
    setFormWarehouseId(warehouses[0]?.id || "");
    setFormSupplierId("");
    setFormPriority("Normal");
    setFormExpectedDate("");
    setFormDepartment("");
    setFormRemarks("");
    setFormItems([]);
  };

  // Open Create Modal
  const handleOpenCreate = () => {
    resetForm();
    if (productsList.length > 0) {
      const firstProd = productsList[0];
      setFormItems([{
        productId: firstProd.id,
        productName: firstProd.name,
        sku: firstProd.sku,
        currentStock: firstProd.currentStock || 0,
        quantity: 1,
        expectedCost: firstProd.purchasePrice || 0,
        unit: firstProd.unit || "Piece",
        taxPercent: 0,
        notes: ""
      }]);
    }
    setActiveModal("create");
  };

  // Open Edit Modal
  const handleOpenEdit = (pr: PurchaseRequisition) => {
    setSelectedPR(pr);
    setFormWarehouseId(pr.warehouseId);
    setFormSupplierId(pr.supplierId || "");
    setFormPriority(pr.priority);
    setFormExpectedDate(pr.expectedDate ? pr.expectedDate.split("T")[0] : "");
    setFormDepartment(pr.department || "");
    setFormRemarks(pr.remarks || "");

    const mappedItems: PRItem[] = (pr.items || []).map((i: any) => ({
      id: i.id,
      productId: i.productId,
      productName: i.product?.name || "Unknown Product",
      sku: i.product?.sku || "",
      currentStock: i.product?.currentStock || 0,
      quantity: i.quantity,
      approvedQty: i.approvedQty,
      expectedCost: Number(i.expectedCost || 0),
      unit: i.unit || "Piece",
      taxPercent: Number(i.taxPercent || 0),
      notes: i.notes || ""
    }));

    setFormItems(mappedItems);
    setActiveModal("edit");
  };

  // Submit Create / Edit PR
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formWarehouseId) return triggerToast("Target Warehouse is required", "error");
    if (formItems.length === 0) return triggerToast("Requisition must contain at least one item", "error");

    // Check for duplicate products in items grid
    const pSet = new Set<string>();
    for (const item of formItems) {
      if (pSet.has(item.productId)) {
        return triggerToast(`Duplicate product found in requisition grid`, "error");
      }
      pSet.add(item.productId);
      if (item.quantity <= 0) {
        return triggerToast(`Requested quantity for ${item.productName || "item"} must be greater than 0`, "error");
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        warehouseId: formWarehouseId,
        supplierId: formSupplierId || undefined,
        priority: formPriority,
        expectedDate: formExpectedDate || undefined,
        department: formDepartment.trim() || undefined,
        remarks: formRemarks.trim() || undefined,
        items: formItems.map(i => ({
          productId: i.productId,
          quantity: i.quantity,
          expectedCost: i.expectedCost,
          unit: i.unit,
          taxPercent: i.taxPercent,
          notes: i.notes
        }))
      };

      const url = activeModal === "edit" && selectedPR ? `/api/purchase-requests/${selectedPR.id}` : "/api/purchase-requests";
      const method = activeModal === "edit" ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save Purchase Requisition");
      }

      triggerToast(activeModal === "edit" ? "Requisition updated successfully" : "Purchase Requisition created successfully", "success");
      setActiveModal(null);
      await fetchRequisitions();
    } catch (err: any) {
      triggerToast(err.message || "Save operation failed", "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Workflow Action (Submit, Approve, Reject, Cancel)
  const handleTriggerAction = (pr: PurchaseRequisition, type: "submit" | "approve" | "reject" | "cancel") => {
    setSelectedPR(pr);
    setActionType(type);
    setActionComments("");
    setActiveModal("statusAction");
  };

  const handleExecuteStatusAction = async () => {
    if (!selectedPR || !actionType) return;
    setActionLoading(true);

    try {
      const res = await fetch(`/api/purchase-requests/${selectedPR.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: actionType,
          comments: actionComments.trim() || undefined
        })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to ${actionType} requisition`);
      }

      triggerToast(`Requisition #${selectedPR.prNumber} successfully ${actionType}d!`, "success");
      setActiveModal(null);
      await fetchRequisitions();
    } catch (err: any) {
      triggerToast(err.message || "Status transition failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Delete PR
  const handleDeletePR = async () => {
    if (!selectedPR) return;
    setActionLoading(true);

    try {
      const res = await fetch(`/api/purchase-requests/${selectedPR.id}`, {
        method: "DELETE"
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to delete Purchase Requisition");
      }

      triggerToast(`Requisition #${selectedPR.prNumber} deleted successfully.`, "success");
      setActiveModal(null);
      await fetchRequisitions();
    } catch (err: any) {
      triggerToast(err.message || "Deletion failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Print PR Handler
  const handlePrintPR = (pr: PurchaseRequisition) => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return triggerToast("Pop-up blocked. Please allow pop-ups to print.", "error");

    const itemsHtml = (pr.items || []).map((i: any, index: number) => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 8px;">${index + 1}</td>
        <td style="padding: 8px;"><strong>${i.product?.name || "Item"}</strong><br/><small style="color: #64748b;">SKU: ${i.product?.sku || "N/A"}</small></td>
        <td style="padding: 8px; text-align: center;">${i.quantity} ${i.unit || "Piece"}</td>
        <td style="padding: 8px; text-align: right;">₹${Number(i.expectedCost || 0).toFixed(2)}</td>
        <td style="padding: 8px; text-align: right;">₹${(i.quantity * Number(i.expectedCost || 0)).toFixed(2)}</td>
      </tr>
    `).join("");

    const totalEst = (pr.items || []).reduce((sum: number, i: any) => sum + (i.quantity * Number(i.expectedCost || 0)), 0);

    printWindow.document.write(`
      <html>
        <head>
          <title>Purchase Requisition ${pr.prNumber}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #0f172a; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
            .badge { padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; }
            th { background: #f8fafc; text-align: left; padding: 8px; border-bottom: 2px solid #e2e8f0; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h2 style="margin:0;">BILLMASTER ENTERPRISE POS</h2>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">PURCHASE REQUISITION DOCUMENT</p>
            </div>
            <div style="text-align: right;">
              <h3 style="margin:0; color: #2563eb;">${pr.prNumber}</h3>
              <p style="margin: 4px 0 0 0; font-size: 12px;">Date: ${new Date(pr.createdAt).toLocaleDateString()}</p>
            </div>
          </div>
          <div style="display: flex; gap: 40px; margin-top: 16px; font-size: 13px;">
            <div>
              <p><strong>Warehouse:</strong> ${pr.warehouse?.name || "N/A"}</p>
              <p><strong>Preferred Supplier:</strong> ${pr.supplier?.name || "None Specified"}</p>
            </div>
            <div>
              <p><strong>Priority:</strong> ${pr.priority}</p>
              <p><strong>Requested By:</strong> ${pr.requestedBy?.name || "User"}</p>
              <p><strong>Status:</strong> ${pr.status}</p>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Product Description</th>
                <th style="text-align: center;">Requested Qty</th>
                <th style="text-align: right;">Est. Price</th>
                <th style="text-align: right;">Line Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div style="text-align: right; margin-top: 16px; font-size: 14px;">
            <p><strong>Total Estimated Cost: ₹${totalEst.toFixed(2)}</strong></p>
          </div>
          <script>window.onload = function() { window.print(); window.close(); };</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Export CSV Handler
  const handleExportCSV = () => {
    if (requisitions.length === 0) return triggerToast("No requisitions to export", "info");

    const headers = ["PR Number", "Status", "Priority", "Warehouse", "Supplier", "Requested By", "Created Date", "Item Count"];
    const rows = requisitions.map(r => [
      r.prNumber,
      r.status,
      r.priority,
      `"${r.warehouse?.name || ""}"`,
      `"${r.supplier?.name || "None"}"`,
      `"${r.requestedBy?.name || ""}"`,
      new Date(r.createdAt).toISOString().split("T")[0],
      r._count?.items || r.items?.length || 0
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Purchase_Requisitions_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported Purchase Requisitions to CSV", "success");
  };

  // Priority Badge Styling
  const renderPriorityBadge = (priority: string) => {
    if (priority === "Urgent") {
      return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-100 text-rose-700 border border-rose-200 animate-pulse"><AlertTriangle size={10} /> Urgent</span>;
    }
    if (priority === "High") {
      return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">High</span>;
    }
    if (priority === "Low") {
      return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">Low</span>;
    }
    return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">Normal</span>;
  };

  // Status Badge Styling
  const renderStatusBadge = (status: string) => {
    if (status === "Approved") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"><CheckCircle2 size={12} /> Approved</span>;
    }
    if (status === "Submitted" || status === "Pending Approval") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200"><Clock size={12} /> Submitted</span>;
    }
    if (status === "Rejected") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200"><XCircle size={12} /> Rejected</span>;
    }
    if (status === "Cancelled") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200"><Ban size={12} /> Cancelled</span>;
    }
    return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200"><FileText size={12} /> Draft</span>;
  };

  return (
    <SidebarLayout title="Purchase Requisitions">
      <div className="bm-page">
        <PageHeader title="Purchase Requisitions" subtitle="Requests raised before a purchase order" />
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

        {/* Top Header Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total PRs</span>
              <FileText size={16} className="text-slate-400" />
            </div>
            <p className="text-2xl font-black text-slate-900 mt-2">{summaryStats.total}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-amber-200 bg-amber-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Pending Review</span>
              <Clock size={16} className="text-amber-500" />
            </div>
            <p className="text-2xl font-black text-amber-900 mt-2">{summaryStats.pending}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-emerald-200 bg-emerald-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Approved</span>
              <CheckCircle2 size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-emerald-900 mt-2">{summaryStats.approved}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-rose-200 bg-rose-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">Rejected</span>
              <XCircle size={16} className="text-rose-500" />
            </div>
            <p className="text-2xl font-black text-rose-900 mt-2">{summaryStats.rejected}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Cancelled</span>
              <Ban size={16} className="text-slate-400" />
            </div>
            <p className="text-2xl font-black text-slate-700 mt-2">{summaryStats.cancelled}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-rose-300 bg-rose-50/40 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-rose-800 uppercase tracking-wider">Urgent Requests</span>
              <AlertTriangle size={16} className="text-rose-600 animate-bounce" />
            </div>
            <p className="text-2xl font-black text-rose-900 mt-2">{summaryStats.urgent}</p>
          </div>
        </div>

        {/* Action Toolbar & Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            
            {/* Search Input */}
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search PR #, supplier, warehouse..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            {/* Quick Filters */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Submitted">Submitted</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Cancelled">Cancelled</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none"
              >
                <option value="All">All Priorities</option>
                <option value="Low">Low</option>
                <option value="Normal">Normal</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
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
                onClick={fetchRequisitions}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
                title="Refresh Requisitions"
              >
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              </button>

              <button
                onClick={handleExportCSV}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all"
              >
                <Download size={14} /> Export CSV
              </button>

              <button
                onClick={handleOpenCreate}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20 transition-all ml-auto md:ml-0"
              >
                <Plus size={15} /> Create Requisition
              </button>
            </div>

          </div>
        </div>

        {/* Requisitions List Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Requisition #</th>
                  <th className="py-3.5 px-4">Request Date</th>
                  <th className="py-3.5 px-4">Warehouse</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4">Priority</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Requested By</th>
                  <th className="py-3.5 px-4 text-center">Items</th>
                  <th className="py-3.5 px-4 text-right">Est. Cost</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Loading Purchase Requisitions...
                    </td>
                  </tr>
                ) : requisitions.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <FileText size={32} className="mx-auto mb-2 opacity-30" />
                      No Purchase Requisitions found matching parameters.
                    </td>
                  </tr>
                ) : (
                  requisitions.map((pr) => {
                    const itemCount = pr._count?.items || pr.items?.length || 0;
                    const totalEst = (pr.items || []).reduce((sum, i) => sum + (i.quantity * Number(i.expectedCost || 0)), 0);

                    return (
                      <tr key={pr.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-black text-blue-600 font-mono">
                          {pr.prNumber}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {new Date(pr.requestDate || pr.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                          {pr.expectedDate && (
                            <div className="text-[10px] text-slate-400 font-normal">Exp: {new Date(pr.expectedDate).toLocaleDateString()}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          {pr.warehouse?.name || "N/A"}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {pr.supplier?.name || <span className="text-slate-400 italic">None Specified</span>}
                        </td>
                        <td className="py-3.5 px-4">
                          {renderPriorityBadge(pr.priority)}
                        </td>
                        <td className="py-3.5 px-4">
                          {renderStatusBadge(pr.status)}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {pr.requestedBy?.name || "User"}
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-slate-800">
                          {itemCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-slate-900">
                          ₹{totalEst.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              onClick={() => { setSelectedPR(pr); setActiveModal("view"); }}
                              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 transition-colors"
                              title="View Detail"
                            >
                              <Eye size={15} />
                            </button>

                            {pr.status === "Draft" && (
                              <>
                                <button
                                  onClick={() => handleOpenEdit(pr)}
                                  className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600 transition-colors"
                                  title="Edit Requisition"
                                >
                                  <Edit2 size={15} />
                                </button>

                                <button
                                  onClick={() => handleTriggerAction(pr, "submit")}
                                  className="p-1.5 hover:bg-amber-50 rounded-lg text-amber-600 transition-colors"
                                  title="Submit for Approval"
                                >
                                  <Send size={15} />
                                </button>

                                <button
                                  onClick={() => { setSelectedPR(pr); setActiveModal("delete"); }}
                                  className="p-1.5 hover:bg-rose-50 rounded-lg text-rose-600 transition-colors"
                                  title="Delete Requisition"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </>
                            )}

                            {(pr.status === "Submitted" || pr.status === "Pending Approval") && (
                              <>
                                <button
                                  onClick={() => handleTriggerAction(pr, "approve")}
                                  className="p-1.5 hover:bg-emerald-50 rounded-lg text-emerald-600 transition-colors"
                                  title="Approve Requisition"
                                >
                                  <Check size={15} />
                                </button>

                                <button
                                  onClick={() => handleTriggerAction(pr, "reject")}
                                  className="p-1.5 hover:bg-rose-50 rounded-lg text-rose-600 transition-colors"
                                  title="Reject Requisition"
                                >
                                  <X size={15} />
                                </button>
                              </>
                            )}

                            <button
                              onClick={() => handlePrintPR(pr)}
                              className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 transition-colors"
                              title="Print Requisition"
                            >
                              <Printer size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Create & Edit Purchase Requisition */}
        {(activeModal === "create" || activeModal === "edit") && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              {/* Header */}
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {activeModal === "edit" ? `Edit Requisition ${selectedPR?.prNumber}` : "New Purchase Requisition"}
                  </h3>
                  <p className="text-xs text-slate-400">Request stock replenishment prior to issuing Purchase Orders</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              {/* Form Body */}
              <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-semibold">
                  
                  {/* Warehouse Selector */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Target Warehouse *</label>
                    <select
                      required
                      value={formWarehouseId}
                      onChange={(e) => setFormWarehouseId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      <option value="">Select Warehouse</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Supplier Selector */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Preferred Supplier</label>
                    <select
                      value={formSupplierId}
                      onChange={(e) => setFormSupplierId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      <option value="">None (Open Requisition)</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Priority */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Priority Level *</label>
                    <select
                      value={formPriority}
                      onChange={(e) => setFormPriority(e.target.value as any)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    >
                      <option value="Low">Low Priority</option>
                      <option value="Normal">Normal Priority</option>
                      <option value="High">High Priority</option>
                      <option value="Urgent">Urgent Priority</option>
                    </select>
                  </div>

                  {/* Expected Date */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Expected Delivery Date</label>
                    <input
                      type="date"
                      value={formExpectedDate}
                      onChange={(e) => setFormExpectedDate(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-semibold">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Department / Segment</label>
                    <input
                      type="text"
                      placeholder="e.g. Retail Store Main Floor, Logistics"
                      value={formDepartment}
                      onChange={(e) => setFormDepartment(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Requisition Remarks</label>
                    <input
                      type="text"
                      placeholder="e.g. Stock exhaustion expected next week"
                      value={formRemarks}
                      onChange={(e) => setFormRemarks(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Items Grid Section */}
                <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider">Requisition Items Grid</h4>
                      <p className="text-[10px] text-slate-400">Specify requested product quantities and estimated costs</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddItemRow}
                      className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <Plus size={14} /> Add Product Line
                    </button>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                          <th className="py-2 px-2">Product *</th>
                          <th className="py-2 px-2 text-center">Curr. Stock</th>
                          <th className="py-2 px-2 text-center">Req. Qty *</th>
                          <th className="py-2 px-2 text-right">Est. Price (₹)</th>
                          <th className="py-2 px-2 text-right">Total (₹)</th>
                          <th className="py-2 px-2 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 font-semibold">
                        {formItems.map((item, idx) => (
                          <tr key={idx} className="hover:bg-white">
                            
                            {/* Product Selector */}
                            <td className="py-2 px-2 min-w-[200px]">
                              <select
                                value={item.productId}
                                onChange={(e) => handleItemChange(idx, "productId", e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none"
                              >
                                {productsList.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name} ({p.sku})
                                  </option>
                                ))}
                              </select>
                            </td>

                            {/* Current Stock */}
                            <td className="py-2 px-2 text-center font-bold text-slate-600">
                              {item.currentStock || 0} {item.unit || "Piece"}
                            </td>

                            {/* Requested Quantity */}
                            <td className="py-2 px-2 w-28">
                              <input
                                type="number"
                                min={1}
                                value={item.quantity}
                                onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                                className="w-full text-center bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-bold focus:outline-none"
                              />
                            </td>

                            {/* Estimated Price */}
                            <td className="py-2 px-2 w-32">
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                value={item.expectedCost}
                                onChange={(e) => handleItemChange(idx, "expectedCost", e.target.value)}
                                className="w-full text-right bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-bold focus:outline-none"
                              />
                            </td>

                            {/* Line Total */}
                            <td className="py-2 px-2 text-right font-black text-slate-900">
                              ₹{(item.quantity * item.expectedCost).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </td>

                            {/* Remove Row */}
                            <td className="py-2 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveItemRow(idx)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                              >
                                <X size={15} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Bar */}
                  <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-xs font-bold text-slate-700">
                    <span>Total Line Items: {formCalculated.totalItems}</span>
                    <span>Total Estimated Cost: <strong className="text-slate-900 text-sm">₹{formCalculated.totalEstimatedCost.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
                  </div>
                </div>

                {/* Footer Buttons */}
                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/20 transition-all flex items-center gap-1.5"
                  >
                    {submitting && <RefreshCw size={14} className="animate-spin" />}
                    {activeModal === "edit" ? "Update Requisition" : "Save Requisition"}
                  </button>
                </div>
              </form>

            </div>
          </div>
        )}

        {/* Modal: View Detail */}
        {activeModal === "view" && selectedPR && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    {selectedPR.prNumber} {renderStatusBadge(selectedPR.status)}
                  </h3>
                  <p className="text-xs text-slate-400">Created on {new Date(selectedPR.createdAt).toLocaleString()}</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Target Warehouse</span>
                    <p className="font-bold text-slate-900">{selectedPR.warehouse?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Preferred Supplier</span>
                    <p className="font-bold text-slate-900">{selectedPR.supplier?.name || "None"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Priority</span>
                    <p>{renderPriorityBadge(selectedPR.priority)}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Requested By</span>
                    <p className="font-bold text-slate-900">{selectedPR.requestedBy?.name || "User"}</p>
                  </div>
                </div>

                {/* Items List */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                        <th className="py-2.5 px-3">Product Description</th>
                        <th className="py-2.5 px-3 text-center">Req. Qty</th>
                        <th className="py-2.5 px-3 text-right">Est. Cost</th>
                        <th className="py-2.5 px-3 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedPR.items || []).map((item: any, idx: number) => (
                        <tr key={idx}>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-900">{item.product?.name || "Product"}</span>
                            <div className="text-[10px] text-slate-400 font-mono">SKU: {item.product?.sku || "N/A"}</div>
                          </td>
                          <td className="py-3 px-3 text-center font-black text-blue-600">
                            {item.quantity} {item.unit || "Piece"}
                          </td>
                          <td className="py-3 px-3 text-right">
                            ₹{Number(item.expectedCost || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right font-black text-slate-900">
                            ₹{(item.quantity * Number(item.expectedCost || 0)).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Approval History */}
                {selectedPR.approvals && selectedPR.approvals.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 text-xs">Workflow Action Timeline</h4>
                    <div className="space-y-1.5">
                      {selectedPR.approvals.map((app: any) => (
                        <div key={app.id} className="p-2.5 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                          <div>
                            <span className="font-bold text-slate-800">{app.action}</span> by <span className="font-semibold text-slate-600">{app.user?.name || "System"}</span>
                            {app.comments && <p className="text-[11px] text-slate-500 italic mt-0.5">"{app.comments}"</p>}
                          </div>
                          <span className="text-[10px] text-slate-400">{new Date(app.createdAt).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons in View Modal */}
              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <button
                  onClick={() => handlePrintPR(selectedPR)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Printer size={14} /> Print Document
                </button>

                <div className="flex gap-2">
                  {(selectedPR.status === "Submitted" || selectedPR.status === "Pending Approval") && (
                    <>
                      <button
                        onClick={() => handleTriggerAction(selectedPR, "approve")}
                        className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md shadow-emerald-600/20"
                      >
                        <Check size={14} /> Approve PR
                      </button>
                      <button
                        onClick={() => handleTriggerAction(selectedPR, "reject")}
                        className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md shadow-rose-600/20"
                      >
                        <X size={14} /> Reject PR
                      </button>
                    </>
                  )}
                  {selectedPR.status === "Draft" && (
                    <button
                      onClick={() => handleTriggerAction(selectedPR, "submit")}
                      className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md shadow-amber-600/20"
                    >
                      <Send size={14} /> Submit PR
                    </button>
                  )}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* Modal: Status Action (Approve / Reject / Cancel) */}
        {activeModal === "statusAction" && selectedPR && actionType && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <h3 className="font-extrabold text-slate-900 text-base capitalize">
                {actionType} Purchase Requisition #{selectedPR.prNumber}
              </h3>
              <p className="text-xs text-slate-500">
                Please enter optional comments or remarks for this workflow transition:
              </p>
              <textarea
                rows={3}
                placeholder="Enter audit remarks or comments..."
                value={actionComments}
                onChange={(e) => setActionComments(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-semibold focus:outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  Cancel
                </button>
                <button
                  onClick={handleExecuteStatusAction}
                  disabled={actionLoading}
                  className={`px-5 py-2 font-bold text-white rounded-xl text-xs flex items-center gap-1.5 shadow-md ${
                    actionType === "approve" ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20" :
                    actionType === "reject" ? "bg-rose-600 hover:bg-rose-700 shadow-rose-600/20" :
                    actionType === "cancel" ? "bg-slate-700 hover:bg-slate-800 shadow-slate-700/20" :
                    "bg-amber-600 hover:bg-amber-700 shadow-amber-600/20"
                  }`}
                >
                  {actionLoading && <RefreshCw size={13} className="animate-spin" />}
                  Confirm {actionType.toUpperCase()}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Delete Confirmation */}
        {activeModal === "delete" && selectedPR && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center">
                <Trash2 size={22} />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">Delete Purchase Requisition</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete <strong className="text-slate-900">{selectedPR.prNumber}</strong>? This action cannot be undone.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setActiveModal(null)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeletePR}
                  disabled={actionLoading}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-rose-600/20"
                >
                  {actionLoading && <RefreshCw size={13} className="animate-spin" />}
                  Confirm Delete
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
