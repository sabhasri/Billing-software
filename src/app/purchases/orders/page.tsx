"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  ShoppingCart,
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
  FileText,
  DollarSign,
  Truck,
  ArrowRight,
  Sparkles,
  Link as LinkIcon
} from "lucide-react";

interface POItem {
  id?: string;
  productId: string;
  productName?: string;
  sku?: string;
  currentStock?: number;
  quantity: number;
  receivedQuantity?: number;
  purchasePrice: number;
  discountPercent?: number;
  gstRate?: number;
  total?: number;
  remarks?: string;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  orderDate: string;
  expectedDeliveryDate?: string | null;
  paymentTerms?: string | null;
  freightCharges: number;
  otherCharges: number;
  subtotal: number;
  discountAmount: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
  currency: string;
  status: "Draft" | "Pending Approval" | "Approved" | "Sent" | "Partially Received" | "Completed" | "Cancelled";
  notes?: string | null;
  supplierId: string;
  supplier: { id: string; name: string; phone?: string; email?: string };
  warehouseId: string;
  warehouse: { id: string; name: string };
  purchaseRequestId?: string | null;
  purchaseRequest?: { id: string; prNumber: string } | null;
  items: any[];
  approvals: { id: string; action: string; comments?: string; createdAt: string; user?: { name: string } }[];
  grns?: { id: string; grnNumber: string; status: string }[];
  createdAt: string;
  updatedAt: string;
}

export default function PurchaseOrdersPage() {
  return (
    <PermissionGuard permission="products.view">
      <PurchaseOrdersContent />
    </PermissionGuard>
  );
}

function PurchaseOrdersContent() {
  // Data States
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [summaryStats, setSummaryStats] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    sent: 0,
    partiallyReceived: 0,
    completed: 0,
    cancelled: 0,
    totalValue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Metadata States
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [productsList, setProductsList] = useState<{ id: string; name: string; sku: string; purchasePrice: number; taxRate: number; unit: string; currentStock?: number }[]>([]);
  const [approvedPRs, setApprovedPRs] = useState<any[]>([]);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Modal States
  const [activeModal, setActiveModal] = useState<"create" | "edit" | "view" | "delete" | "statusAction" | "convertPR" | null>(null);
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null);

  // Status Action Modal State
  const [actionType, setActionType] = useState<"approve" | "send" | "cancel" | null>(null);
  const [actionComments, setActionComments] = useState("");
  const [actionLoading, setActionLoading] = useState(false);

  // Toast Notification
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const triggerToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // Form State
  const [formSupplierId, setFormSupplierId] = useState("");
  const [formWarehouseId, setFormWarehouseId] = useState("");
  const [formPRId, setFormPRId] = useState("");
  const [formExpectedDate, setFormExpectedDate] = useState("");
  const [formTerms, setFormTerms] = useState("Net 30");
  const [formFreight, setFormFreight] = useState(0);
  const [formOtherCharges, setFormOtherCharges] = useState(0);
  const [formNotes, setFormNotes] = useState("");
  const [formItems, setFormItems] = useState<POItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Fetch Purchase Orders
  const fetchOrders = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery) params.append("search", searchQuery);
      if (statusFilter !== "All") params.append("status", statusFilter);
      if (supplierFilter) params.append("supplierId", supplierFilter);
      if (warehouseFilter) params.append("warehouseId", warehouseFilter);
      if (startDate) params.append("startDate", startDate);
      if (endDate) params.append("endDate", endDate);
      params.append("page", String(currentPage));
      params.append("limit", String(pageSize));

      const res = await fetch(`/api/purchase-orders?${params}`);
      if (!res.ok) throw new Error(`HTTP Error ${res.status}`);
      const json = await res.json();

      setOrders(json.data || []);
      if (json.summaryStats) setSummaryStats(json.summaryStats);
    } catch (err: any) {
      console.error("Fetch Orders Error:", err);
      setError(err?.message || "Failed to load Purchase Orders");
    } finally {
      setLoading(false);
    }
  };

  // Load Metadata (Warehouses, Suppliers, Products, Approved PRs)
  const loadMetadata = async () => {
    try {
      const [whRes, suppRes, prodRes, prRes] = await Promise.all([
        fetch("/api/warehouses"),
        fetch("/api/suppliers"),
        fetch("/api/products?limit=500"),
        fetch("/api/purchase-requests?status=Approved"),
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
          purchasePrice: Number(p.purchasePrice || 0),
          taxRate: Number(p.taxRate || 0),
          unit: p.unit || "Piece",
          currentStock: p.currentStock || p.stock || 0
        })));
      }
      if (prRes.ok) {
        const prsData = await prRes.json();
        setApprovedPRs(prsData.data || []);
      }
    } catch (err) {
      console.error("Metadata load error:", err);
    }
  };

  useEffect(() => {
    loadMetadata();
  }, []);

  useEffect(() => {
    fetchOrders();
  }, [searchQuery, statusFilter, supplierFilter, warehouseFilter, startDate, endDate, currentPage, pageSize]);

  // Handle Form Item Management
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
        purchasePrice: firstProd.purchasePrice || 0,
        discountPercent: 0,
        gstRate: firstProd.taxRate || 0,
        remarks: ""
      }
    ]);
  };

  const handleRemoveItemRow = (index: number) => {
    setFormItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index: number, field: keyof POItem, value: any) => {
    setFormItems(prev => {
      const updated = [...prev];
      const target = { ...updated[index] };

      if (field === "productId") {
        const found = productsList.find(p => p.id === value);
        if (found) {
          target.productId = found.id;
          target.productName = found.name;
          target.sku = found.sku;
          target.purchasePrice = found.purchasePrice || 0;
          target.gstRate = found.taxRate || 0;
          target.currentStock = found.currentStock || 0;
        }
      } else if (field === "quantity") {
        target.quantity = Math.max(1, parseInt(value, 10) || 1);
      } else if (field === "purchasePrice") {
        target.purchasePrice = Math.max(0, parseFloat(value) || 0);
      } else if (field === "discountPercent") {
        target.discountPercent = Math.min(100, Math.max(0, parseFloat(value) || 0));
      } else if (field === "gstRate") {
        target.gstRate = Math.max(0, parseFloat(value) || 0);
      } else {
        (target as any)[field] = value;
      }

      updated[index] = target;
      return updated;
    });
  };

  // Form Calculations
  const formCalculated = useMemo(() => {
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTax = 0;

    formItems.forEach(i => {
      const lineGross = i.quantity * i.purchasePrice;
      const lineDisc = (lineGross * (i.discountPercent || 0)) / 100;
      const lineTaxable = lineGross - lineDisc;
      const lineTax = (lineTaxable * (i.gstRate || 0)) / 100;

      subtotal += lineGross;
      totalDiscount += lineDisc;
      totalTax += lineTax;
    });

    const taxableAmount = Math.max(0, subtotal - totalDiscount);
    const grandTotal = taxableAmount + totalTax + Number(formFreight || 0) + Number(formOtherCharges || 0);

    return {
      subtotal,
      totalDiscount,
      taxableAmount,
      cgst: totalTax / 2,
      sgst: totalTax / 2,
      totalTax,
      grandTotal
    };
  }, [formItems, formFreight, formOtherCharges]);

  // Reset Form
  const resetForm = () => {
    setFormSupplierId(suppliers[0]?.id || "");
    setFormWarehouseId(warehouses[0]?.id || "");
    setFormPRId("");
    setFormExpectedDate("");
    setFormTerms("Net 30");
    setFormFreight(0);
    setFormOtherCharges(0);
    setFormNotes("");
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
        purchasePrice: firstProd.purchasePrice || 0,
        discountPercent: 0,
        gstRate: firstProd.taxRate || 0,
        remarks: ""
      }]);
    }
    setActiveModal("create");
  };

  // Open Edit Modal
  const handleOpenEdit = (po: PurchaseOrder) => {
    setSelectedPO(po);
    setFormSupplierId(po.supplierId);
    setFormWarehouseId(po.warehouseId);
    setFormPRId(po.purchaseRequestId || "");
    setFormExpectedDate(po.expectedDeliveryDate ? po.expectedDeliveryDate.split("T")[0] : "");
    setFormTerms(po.paymentTerms || "Net 30");
    setFormFreight(Number(po.freightCharges || 0));
    setFormOtherCharges(Number(po.otherCharges || 0));
    setFormNotes(po.notes || "");

    const mappedItems: POItem[] = (po.items || []).map((i: any) => ({
      id: i.id,
      productId: i.productId,
      productName: i.product?.name || "Product",
      sku: i.product?.sku || "",
      currentStock: i.product?.currentStock || 0,
      quantity: i.quantity,
      receivedQuantity: i.receivedQuantity || 0,
      purchasePrice: Number(i.purchasePrice || 0),
      discountPercent: Number(i.discountPercent || 0),
      gstRate: Number(i.gstRate || 0),
      remarks: i.remarks || ""
    }));

    setFormItems(mappedItems);
    setActiveModal("edit");
  };

  // Form Submission
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formSupplierId) return triggerToast("Supplier is mandatory for Purchase Order", "error");
    if (!formWarehouseId) return triggerToast("Warehouse is mandatory for Purchase Order", "error");
    if (formItems.length === 0) return triggerToast("Purchase Order must contain at least one item", "error");

    const pSet = new Set<string>();
    for (const item of formItems) {
      if (pSet.has(item.productId)) {
        return triggerToast("Duplicate product found in item list", "error");
      }
      pSet.add(item.productId);
      if (item.quantity <= 0) {
        return triggerToast(`Ordered quantity for ${item.productName || "item"} must be greater than 0`, "error");
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        supplierId: formSupplierId,
        warehouseId: formWarehouseId,
        purchaseRequestId: formPRId || undefined,
        expectedDeliveryDate: formExpectedDate || undefined,
        terms: formTerms,
        shippingCharge: Number(formFreight || 0),
        remarks: formNotes.trim() || undefined,
        discountAmount: formCalculated.totalDiscount,
        cgst: formCalculated.cgst,
        sgst: formCalculated.sgst,
        items: formItems.map(i => ({
          productId: i.productId,
          quantity: i.quantity,
          purchasePrice: i.purchasePrice,
          discountPercent: i.discountPercent || 0,
          gstRate: i.gstRate || 0
        }))
      };

      const url = activeModal === "edit" && selectedPO ? `/api/purchase-orders/${selectedPO.id}` : "/api/purchase-orders";
      const method = activeModal === "edit" ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save Purchase Order");
      }

      triggerToast(activeModal === "edit" ? "Purchase Order updated successfully" : "Purchase Order created successfully", "success");
      setActiveModal(null);
      await fetchOrders();
      await loadMetadata();
    } catch (err: any) {
      triggerToast(err.message || "Save operation failed", "error");
    } finally {
      setSubmitting(false);
    }
  };

  // Convert Approved PR to PO
  const handleConvertPRToPO = async (prId: string) => {
    setActionLoading(true);
    try {
      const res = await fetch("/api/purchase-orders/from-pr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prId }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to generate PO from Requisition");
      }

      triggerToast(`Purchase Order generated successfully from Requisition!`, "success");
      setActiveModal(null);
      await fetchOrders();
      await loadMetadata();
    } catch (err: any) {
      triggerToast(err.message || "PO Generation failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Execute Status Action (Approve, Send, Cancel)
  const handleTriggerAction = (po: PurchaseOrder, type: "approve" | "send" | "cancel") => {
    setSelectedPO(po);
    setActionType(type);
    setActionComments("");
    setActiveModal("statusAction");
  };

  const handleExecuteStatusAction = async () => {
    if (!selectedPO || !actionType) return;
    setActionLoading(true);

    try {
      const res = await fetch(`/api/purchase-orders/${selectedPO.id}/${actionType}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comments: actionComments.trim() || undefined })
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || `Failed to ${actionType} Purchase Order`);
      }

      triggerToast(`Purchase Order #${selectedPO.poNumber} successfully ${actionType}d!`, "success");
      setActiveModal(null);
      await fetchOrders();
    } catch (err: any) {
      triggerToast(err.message || "Workflow action failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Delete PO
  const handleDeletePO = async () => {
    if (!selectedPO) return;
    setActionLoading(true);

    try {
      const res = await fetch(`/api/purchase-orders/${selectedPO.id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to delete Purchase Order");

      triggerToast(`Purchase Order #${selectedPO.poNumber} deleted successfully.`, "success");
      setActiveModal(null);
      await fetchOrders();
    } catch (err: any) {
      triggerToast(err.message || "Deletion failed", "error");
    } finally {
      setActionLoading(false);
    }
  };

  // Print PO Document
  const handlePrintPO = (po: PurchaseOrder) => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) return triggerToast("Pop-up blocked. Please allow pop-ups to print.", "error");

    const itemsHtml = (po.items || []).map((i: any, index: number) => {
      const lineGross = i.quantity * Number(i.purchasePrice || 0);
      const lineDisc = (lineGross * Number(i.discountPercent || 0)) / 100;
      const lineNet = lineGross - lineDisc;
      return `
        <tr style="border-bottom: 1px solid #e2e8f0;">
          <td style="padding: 8px;">${index + 1}</td>
          <td style="padding: 8px;"><strong>${i.product?.name || "Item"}</strong><br/><small style="color: #64748b;">SKU: ${i.product?.sku || "N/A"}</small></td>
          <td style="padding: 8px; text-align: center;">${i.quantity}</td>
          <td style="padding: 8px; text-align: right;">₹${Number(i.purchasePrice || 0).toFixed(2)}</td>
          <td style="padding: 8px; text-align: right;">${i.discountPercent || 0}%</td>
          <td style="padding: 8px; text-align: right;">${i.gstRate || 0}%</td>
          <td style="padding: 8px; text-align: right;">₹${Number(i.total || lineNet).toFixed(2)}</td>
        </tr>
      `;
    }).join("");

    printWindow.document.write(`
      <html>
        <head>
          <title>Purchase Order ${po.poNumber}</title>
          <style>
            body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #0f172a; }
            .header { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 12px; }
            table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
            th { background: #f8fafc; text-align: left; padding: 8px; border-bottom: 2px solid #e2e8f0; }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h2 style="margin:0;">BILLMASTER ENTERPRISE POS</h2>
              <p style="margin: 4px 0 0 0; color: #64748b; font-size: 13px;">PURCHASE ORDER DOCUMENT</p>
            </div>
            <div style="text-align: right;">
              <h3 style="margin:0; color: #2563eb;">${po.poNumber}</h3>
              <p style="margin: 4px 0 0 0; font-size: 12px;">Order Date: ${new Date(po.orderDate).toLocaleDateString()}</p>
            </div>
          </div>
          <div style="display: flex; justify-content: space-between; margin-top: 16px; font-size: 12px;">
            <div>
              <p><strong>Supplier:</strong> ${po.supplier?.name || "N/A"}</p>
              <p><strong>Phone:</strong> ${po.supplier?.phone || "N/A"}</p>
            </div>
            <div>
              <p><strong>Target Warehouse:</strong> ${po.warehouse?.name || "N/A"}</p>
              <p><strong>Payment Terms:</strong> ${po.paymentTerms || "Net 30"}</p>
              <p><strong>Status:</strong> ${po.status}</p>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Product</th>
                <th style="text-align: center;">Qty</th>
                <th style="text-align: right;">Unit Price</th>
                <th style="text-align: right;">Disc %</th>
                <th style="text-align: right;">GST %</th>
                <th style="text-align: right;">Total Amount</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div style="text-align: right; margin-top: 16px; font-size: 13px;">
            <p>Subtotal: ₹${Number(po.subtotal || 0).toFixed(2)}</p>
            <p>Tax (CGST + SGST): ₹${(Number(po.cgst || 0) + Number(po.sgst || 0)).toFixed(2)}</p>
            <p>Freight & Charges: ₹${Number(po.freightCharges || 0).toFixed(2)}</p>
            <h3 style="margin-top: 8px; color: #0f172a;">Grand Total: ₹${Number(po.total || 0).toFixed(2)}</h3>
          </div>
          <script>window.onload = function() { window.print(); window.close(); };</script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Export CSV
  const handleExportCSV = () => {
    if (orders.length === 0) return triggerToast("No purchase orders to export", "info");

    const headers = ["PO Number", "Status", "Supplier", "Warehouse", "Order Date", "Delivery Date", "Total Amount"];
    const rows = orders.map(o => [
      o.poNumber,
      o.status,
      `"${o.supplier?.name || ""}"`,
      `"${o.warehouse?.name || ""}"`,
      new Date(o.orderDate || o.createdAt).toISOString().split("T")[0],
      o.expectedDeliveryDate ? new Date(o.expectedDeliveryDate).toISOString().split("T")[0] : "N/A",
      Number(o.total || 0).toFixed(2)
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Purchase_Orders_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast("Exported Purchase Orders to CSV", "success");
  };

  // Render Status Badge
  const renderStatusBadge = (status: string) => {
    if (status === "Approved") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"><CheckCircle2 size={12} /> Approved</span>;
    }
    if (status === "Sent") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-cyan-50 text-cyan-700 border border-cyan-200"><Send size={12} /> Sent to Supplier</span>;
    }
    if (status === "Partially Received") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200"><Truck size={12} /> Part. Received</span>;
    }
    if (status === "Completed") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-green-50 text-green-700 border border-green-200"><CheckCircle2 size={12} /> Completed</span>;
    }
    if (status === "Pending Approval") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200"><Clock size={12} /> Pending Approval</span>;
    }
    if (status === "Cancelled") {
      return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200"><Ban size={12} /> Cancelled</span>;
    }
    return <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200"><FileText size={12} /> Draft</span>;
  };

  return (
    <SidebarLayout title="Purchase Orders">
      <div className="bm-page">
        <PageHeader title="Purchase Orders" subtitle="Create, approve and track orders to suppliers" />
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

        {/* Dashboard Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total POs</span>
              <ShoppingCart size={16} className="text-slate-400" />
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
              <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Approved POs</span>
              <CheckCircle2 size={16} className="text-emerald-500" />
            </div>
            <p className="text-2xl font-black text-emerald-900 mt-2">{summaryStats.approved}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-cyan-200 bg-cyan-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-cyan-700 uppercase tracking-wider">Sent to Supplier</span>
              <Send size={16} className="text-cyan-500" />
            </div>
            <p className="text-2xl font-black text-cyan-900 mt-2">{summaryStats.sent}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-purple-200 bg-purple-50/20 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">Part. Received</span>
              <Truck size={16} className="text-purple-500" />
            </div>
            <p className="text-2xl font-black text-purple-900 mt-2">{summaryStats.partiallyReceived}</p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Value</span>
              <DollarSign size={16} className="text-slate-400" />
            </div>
            <p className="text-lg font-black text-slate-900 mt-2 truncate">₹{summaryStats.totalValue.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</p>
          </div>
        </div>

        {/* Action Toolbar & Filters */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
          <div className="flex flex-col md:flex-row items-center justify-between gap-3">
            
            {/* Search */}
            <div className="relative w-full md:w-80">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
              <input
                type="text"
                placeholder="Search PO #, supplier, warehouse..."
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
                <option value="Pending Approval">Pending Approval</option>
                <option value="Approved">Approved</option>
                <option value="Sent">Sent to Supplier</option>
                <option value="Partially Received">Partially Received</option>
                <option value="Completed">Completed</option>
                <option value="Cancelled">Cancelled</option>
              </select>

              <select
                value={supplierFilter}
                onChange={(e) => setSupplierFilter(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none max-w-[140px] truncate"
              >
                <option value="">All Suppliers</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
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
                onClick={fetchOrders}
                className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all"
                title="Refresh"
              >
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              </button>

              <button
                onClick={handleExportCSV}
                className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all"
              >
                <Download size={14} /> Export CSV
              </button>

              {approvedPRs.length > 0 && (
                <button
                  onClick={() => setActiveModal("convertPR")}
                  className="px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 font-extrabold rounded-xl text-xs flex items-center gap-1.5 border border-amber-200 transition-all"
                >
                  <Sparkles size={14} className="text-amber-600" /> Convert PR ({approvedPRs.length})
                </button>
              )}

              <button
                onClick={handleOpenCreate}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/20 transition-all ml-auto md:ml-0"
              >
                <Plus size={15} /> New Purchase Order
              </button>
            </div>

          </div>
        </div>

        {/* Purchase Orders List Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">PO Number</th>
                  <th className="py-3.5 px-4">Order Date</th>
                  <th className="py-3.5 px-4">Supplier</th>
                  <th className="py-3.5 px-4">Warehouse</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-center">Linked PR</th>
                  <th className="py-3.5 px-4 text-right">Total Amount</th>
                  <th className="py-3.5 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <RefreshCw size={24} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Loading Purchase Orders...
                    </td>
                  </tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400">
                      <ShoppingCart size={32} className="mx-auto mb-2 opacity-30" />
                      No Purchase Orders found.
                    </td>
                  </tr>
                ) : (
                  orders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4 font-black text-blue-600 font-mono">
                        {po.poNumber}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {new Date(po.orderDate || po.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        {po.expectedDeliveryDate && (
                          <div className="text-[10px] text-slate-400 font-normal">Delivery: {new Date(po.expectedDeliveryDate).toLocaleDateString()}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">
                        {po.supplier?.name || "N/A"}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {po.warehouse?.name || "N/A"}
                      </td>
                      <td className="py-3.5 px-4">
                        {renderStatusBadge(po.status)}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {po.purchaseRequest ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            <LinkIcon size={10} /> {po.purchaseRequest.prNumber}
                          </span>
                        ) : (
                          <span className="text-slate-300 italic">Direct</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-black text-slate-900">
                        ₹{Number(po.total || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => { setSelectedPO(po); setActiveModal("view"); }}
                            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 transition-colors"
                            title="View Detail"
                          >
                            <Eye size={15} />
                          </button>

                          {(po.status === "Draft" || po.status === "Pending Approval") && (
                            <>
                              <button
                                onClick={() => handleOpenEdit(po)}
                                className="p-1.5 hover:bg-blue-50 rounded-lg text-blue-600 transition-colors"
                                title="Edit PO"
                              >
                                <Edit2 size={15} />
                              </button>

                              <button
                                onClick={() => handleTriggerAction(po, "approve")}
                                className="p-1.5 hover:bg-emerald-50 rounded-lg text-emerald-600 transition-colors"
                                title="Approve PO"
                              >
                                <Check size={15} />
                              </button>
                            </>
                          )}

                          {po.status === "Approved" && (
                            <button
                              onClick={() => handleTriggerAction(po, "send")}
                              className="p-1.5 hover:bg-cyan-50 rounded-lg text-cyan-600 transition-colors"
                              title="Send to Supplier"
                            >
                              <Send size={15} />
                            </button>
                          )}

                          {(po.status === "Draft" || po.status === "Pending Approval" || po.status === "Approved" || po.status === "Sent") && (
                            <button
                              onClick={() => handleTriggerAction(po, "cancel")}
                              className="p-1.5 hover:bg-rose-50 rounded-lg text-rose-600 transition-colors"
                              title="Cancel PO"
                            >
                              <Ban size={15} />
                            </button>
                          )}

                          {po.status === "Draft" && (
                            <button
                              onClick={() => { setSelectedPO(po); setActiveModal("delete"); }}
                              className="p-1.5 hover:bg-rose-50 rounded-lg text-rose-600 transition-colors"
                              title="Delete Draft PO"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}

                          <button
                            onClick={() => handlePrintPO(po)}
                            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-slate-900 transition-colors"
                            title="Print PO"
                          >
                            <Printer size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal: Create & Edit Purchase Order */}
        {(activeModal === "create" || activeModal === "edit") && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    {activeModal === "edit" ? `Edit Purchase Order ${selectedPO?.poNumber}` : "New Purchase Order"}
                  </h3>
                  <p className="text-xs text-slate-400">Issue formal Purchase Order to Supplier</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs font-semibold">
                  
                  {/* Supplier */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Supplier *</label>
                    <select
                      required
                      value={formSupplierId}
                      onChange={(e) => setFormSupplierId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    >
                      <option value="">Select Supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Target Warehouse */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Target Warehouse *</label>
                    <select
                      required
                      value={formWarehouseId}
                      onChange={(e) => setFormWarehouseId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    >
                      <option value="">Select Warehouse</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>{w.name}</option>
                      ))}
                    </select>
                  </div>

                  {/* Payment Terms */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Payment Terms</label>
                    <select
                      value={formTerms}
                      onChange={(e) => setFormTerms(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    >
                      <option value="Net 30">Net 30 Days</option>
                      <option value="Net 15">Net 15 Days</option>
                      <option value="Net 60">Net 60 Days</option>
                      <option value="Cash on Delivery">Cash on Delivery (COD)</option>
                      <option value="Advance">100% Advance Payment</option>
                    </select>
                  </div>

                  {/* Expected Delivery Date */}
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Expected Delivery Date</label>
                    <input
                      type="date"
                      value={formExpectedDate}
                      onChange={(e) => setFormExpectedDate(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-semibold">
                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Freight & Shipping Charges (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={formFreight}
                      onChange={(e) => setFormFreight(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Other Handling Charges (₹)</label>
                    <input
                      type="number"
                      min={0}
                      value={formOtherCharges}
                      onChange={(e) => setFormOtherCharges(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Order Notes / Terms</label>
                    <input
                      type="text"
                      placeholder="e.g. Please deliver between 9 AM and 5 PM"
                      value={formNotes}
                      onChange={(e) => setFormNotes(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Items Grid */}
                <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider">Order Items Grid</h4>
                      <p className="text-[10px] text-slate-400">Add products, specify quantities, rates, discounts, and GST</p>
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
                          <th className="py-2 px-2 text-center">Ord. Qty *</th>
                          <th className="py-2 px-2 text-right">Price (₹)</th>
                          <th className="py-2 px-2 text-right">Disc %</th>
                          <th className="py-2 px-2 text-right">GST %</th>
                          <th className="py-2 px-2 text-right">Line Total (₹)</th>
                          <th className="py-2 px-2 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 font-semibold">
                        {formItems.map((item, idx) => {
                          const lineGross = item.quantity * item.purchasePrice;
                          const lineDisc = (lineGross * (item.discountPercent || 0)) / 100;
                          const lineTaxable = lineGross - lineDisc;
                          const lineNet = lineTaxable + (lineTaxable * (item.gstRate || 0)) / 100;

                          return (
                            <tr key={idx} className="hover:bg-white">
                              <td className="py-2 px-2 min-w-[200px]">
                                <select
                                  value={item.productId}
                                  onChange={(e) => handleItemChange(idx, "productId", e.target.value)}
                                  className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-semibold focus:outline-none"
                                >
                                  {productsList.map((p) => (
                                    <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>
                                  ))}
                                </select>
                              </td>
                              <td className="py-2 px-2 text-center font-bold text-slate-600">
                                {item.currentStock || 0}
                              </td>
                              <td className="py-2 px-2 w-24">
                                <input
                                  type="number"
                                  min={1}
                                  value={item.quantity}
                                  onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                                  className="w-full text-center bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-bold focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2 w-28">
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  value={item.purchasePrice}
                                  onChange={(e) => handleItemChange(idx, "purchasePrice", e.target.value)}
                                  className="w-full text-right bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-bold focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2 w-20">
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  max={100}
                                  value={item.discountPercent}
                                  onChange={(e) => handleItemChange(idx, "discountPercent", e.target.value)}
                                  className="w-full text-right bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-bold focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2 w-20">
                                <input
                                  type="number"
                                  step="0.1"
                                  min={0}
                                  value={item.gstRate}
                                  onChange={(e) => handleItemChange(idx, "gstRate", e.target.value)}
                                  className="w-full text-right bg-white border border-slate-200 rounded-lg px-2 py-1.5 font-bold focus:outline-none"
                                />
                              </td>
                              <td className="py-2 px-2 text-right font-black text-slate-900">
                                ₹{lineNet.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </td>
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
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Summary Footer Calculation */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-slate-200 text-xs font-bold text-slate-700">
                    <div>Gross Subtotal: <span className="text-slate-900">₹{formCalculated.subtotal.toFixed(2)}</span></div>
                    <div>Discount Amount: <span className="text-rose-600">-₹{formCalculated.totalDiscount.toFixed(2)}</span></div>
                    <div>GST (CGST + SGST): <span className="text-blue-600">₹{formCalculated.totalTax.toFixed(2)}</span></div>
                    <div className="text-right">Grand Total: <strong className="text-slate-900 text-sm">₹{formCalculated.grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-600/20 flex items-center gap-1.5"
                  >
                    {submitting && <RefreshCw size={14} className="animate-spin" />}
                    {activeModal === "edit" ? "Update Purchase Order" : "Create Purchase Order"}
                  </button>
                </div>
              </form>

            </div>
          </div>
        )}

        {/* Modal: Convert Approved PR to PO */}
        {activeModal === "convertPR" && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base flex items-center gap-2">
                    <Sparkles className="text-amber-500" size={18} /> Convert Approved Requisition to Purchase Order
                  </h3>
                  <p className="text-xs text-slate-400">Select an approved PR to auto-generate a Purchase Order</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                {approvedPRs.length === 0 ? (
                  <p className="text-center py-8 text-xs text-slate-400">No Approved Purchase Requisitions available for conversion.</p>
                ) : (
                  approvedPRs.map((pr) => (
                    <div key={pr.id} className="p-4 bg-slate-50 rounded-2xl border border-slate-200 flex items-center justify-between hover:bg-slate-100/80 transition-all">
                      <div>
                        <span className="font-mono font-black text-blue-600 text-xs">{pr.prNumber}</span>
                        <p className="text-xs font-bold text-slate-900 mt-0.5">Warehouse: {pr.warehouse?.name} | Supplier: {pr.supplier?.name || "None Specified"}</p>
                        <p className="text-[10px] text-slate-400">Items: {pr._count?.items || pr.items?.length || 0} line items | Priority: {pr.priority}</p>
                      </div>
                      <button
                        onClick={() => handleConvertPRToPO(pr.id)}
                        disabled={actionLoading}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-extrabold rounded-xl text-xs shadow-sm flex items-center gap-1.5"
                      >
                        {actionLoading && <RefreshCw size={12} className="animate-spin" />}
                        Convert to PO <ArrowRight size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* Modal: View PO Detail */}
        {activeModal === "view" && selectedPO && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
              
              <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                <div>
                  <h3 className="font-black text-slate-900 text-base flex items-center gap-2">
                    {selectedPO.poNumber} {renderStatusBadge(selectedPO.status)}
                  </h3>
                  <p className="text-xs text-slate-400">Created on {new Date(selectedPO.createdAt).toLocaleString()}</p>
                </div>
                <button onClick={() => setActiveModal(null)} className="p-2 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200">
                  <X size={18} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs font-semibold">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-4 bg-slate-50 rounded-2xl border border-slate-100">
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Supplier</span>
                    <p className="font-bold text-slate-900">{selectedPO.supplier?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Target Warehouse</span>
                    <p className="font-bold text-slate-900">{selectedPO.warehouse?.name || "N/A"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Payment Terms</span>
                    <p className="font-bold text-slate-900">{selectedPO.paymentTerms || "Net 30"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-black text-slate-400 uppercase">Grand Total</span>
                    <p className="font-black text-slate-900 text-sm">₹{Number(selectedPO.total || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
                  </div>
                </div>

                {/* Items List */}
                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-black text-slate-400 uppercase">
                        <th className="py-2.5 px-3">Product Description</th>
                        <th className="py-2.5 px-3 text-center">Ordered Qty</th>
                        <th className="py-2.5 px-3 text-center">Received Qty</th>
                        <th className="py-2.5 px-3 text-right">Unit Price</th>
                        <th className="py-2.5 px-3 text-right">Line Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selectedPO.items || []).map((item: any, idx: number) => (
                        <tr key={idx}>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-900">{item.product?.name || "Product"}</span>
                            <div className="text-[10px] text-slate-400 font-mono">SKU: {item.product?.sku || "N/A"}</div>
                          </td>
                          <td className="py-3 px-3 text-center font-black text-blue-600">
                            {item.quantity}
                          </td>
                          <td className="py-3 px-3 text-center font-bold text-emerald-600">
                            {item.receivedQuantity || 0}
                          </td>
                          <td className="py-3 px-3 text-right">
                            ₹{Number(item.purchasePrice || 0).toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right font-black text-slate-900">
                            ₹{Number(item.total || 0).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Approvals Log */}
                {selectedPO.approvals && selectedPO.approvals.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-900 text-xs">Workflow Action Timeline</h4>
                    <div className="space-y-1.5">
                      {selectedPO.approvals.map((app: any) => (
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

              <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
                <button
                  onClick={() => handlePrintPO(selectedPO)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Printer size={14} /> Print Document
                </button>

                <div className="flex gap-2">
                  {(selectedPO.status === "Draft" || selectedPO.status === "Pending Approval") && (
                    <button
                      onClick={() => handleTriggerAction(selectedPO, "approve")}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md shadow-emerald-600/20"
                    >
                      <Check size={14} /> Approve PO
                    </button>
                  )}
                  {selectedPO.status === "Approved" && (
                    <button
                      onClick={() => handleTriggerAction(selectedPO, "send")}
                      className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs flex items-center gap-1 shadow-md shadow-cyan-600/20"
                    >
                      <Send size={14} /> Send to Supplier
                    </button>
                  )}
                </div>
              </div>

            </div>
          </div>
        )}

        {/* Modal: Status Action (Approve / Send / Cancel) */}
        {activeModal === "statusAction" && selectedPO && actionType && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <h3 className="font-extrabold text-slate-900 text-base capitalize">
                {actionType} Purchase Order #{selectedPO.poNumber}
              </h3>
              <p className="text-xs text-slate-500">
                Please enter optional comments for this workflow action:
              </p>
              <textarea
                rows={3}
                placeholder="Enter remarks..."
                value={actionComments}
                onChange={(e) => setActionComments(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-semibold focus:outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs">
                  Cancel
                </button>
                <button
                  onClick={handleExecuteStatusAction}
                  disabled={actionLoading}
                  className={`px-5 py-2 font-bold text-white rounded-xl text-xs flex items-center gap-1.5 shadow-md ${
                    actionType === "approve" ? "bg-emerald-600 hover:bg-emerald-700" :
                    actionType === "send" ? "bg-cyan-600 hover:bg-cyan-700" : "bg-rose-600 hover:bg-rose-700"
                  }`}
                >
                  {actionLoading && <RefreshCw size={13} className="animate-spin" />}
                  Confirm {actionType.toUpperCase()}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Delete PO */}
        {activeModal === "delete" && selectedPO && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-md p-6 space-y-4 font-sans animate-in zoom-in-95 duration-200">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center">
                <Trash2 size={22} />
              </div>
              <div>
                <h3 className="font-extrabold text-slate-900 text-base">Delete Purchase Order</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete draft <strong className="text-slate-900">{selectedPO.poNumber}</strong>?
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setActiveModal(null)} className="px-4 py-2 bg-slate-100 text-slate-700 font-bold rounded-xl text-xs">
                  Cancel
                </button>
                <button
                  onClick={handleDeletePO}
                  disabled={actionLoading}
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md"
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
