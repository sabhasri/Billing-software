"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import { AreaChart, BarsChart, ValueDonut } from "@/components/reports/charts";
import { DataTable, Panel, Row, SearchBox, StatCards } from "@/components/reports/ui";
import styles from "@/components/reports/reports.module.css";
import { PermissionGuard } from "@/components/PermissionGuard";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useStoreConfig } from "@/hooks/useStoreConfig";
import { useStore } from "@/hooks/useStore";
import {
  store,
  Product,
  Invoice,
  Customer,
  Supplier,
  StockMovement,
  CustomerPayment,
  SupplierPayment,
  PurchaseOrder
} from "@/lib/store";
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  BarChart3,
  Building2,
  Clock,
  CreditCard,
  Download,
  FileText,
  Gauge,
  Layers,
  LayoutGrid,
  List,
  Package,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  X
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

/** yyyy-mm-dd in local time. */
const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** The calendar day of a stored date, whether it arrives as a day or as a full timestamp. */
const dayOf = (value: string) => (value && value.includes("T") ? isoLocal(new Date(value)) : (value || "").substring(0, 10));

/** An invoice keeps its original timestamp for filtering; `date` is only for showing. */
type ReportInvoice = Invoice & { isoDate: string };

const tabs = [
  { id: "overview", label: "Executive Dashboard" },
  { id: "sales", label: "Sales Analytics" },
  { id: "products", label: "Product Analytics" },
  { id: "customers", label: "Customer Analytics" },
  { id: "suppliers", label: "Supplier Analytics" },
  { id: "inventory", label: "Inventory Analytics" },
  { id: "financials", label: "Financial Dashboard" }
] as const;

type DatePreset = "Today" | "This Week" | "This Month" | "This Quarter" | "This Year" | "Custom";
type ActiveTab = "overview" | "sales" | "products" | "customers" | "suppliers" | "inventory" | "financials";

interface ScheduledReport {
  id: string;
  name: string;
  type: string;
  frequency: string;
  format: string;
  email: string;
  time: string;
}

export default function ReportsPage() {
  return (
    <PermissionGuard permission="reports.view">
      <ReportsPageContent />
    </PermissionGuard>
  );
}

function ReportsPageContent() {
  const { user: currentUser } = useCurrentUser();
  const { store: storeData } = useStore();
  const [mounted, setMounted] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<ReportInvoice[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string; totalQuantity: number }[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [customerPayments, setCustomerPayments] = useState<CustomerPayment[]>([]);
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);

  // Filters State
  const [datePreset, setDatePreset] = useState<DatePreset>("This Month");
  const [startDate, setStartDate] = useState(() => isoLocal(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [endDate, setEndDate] = useState(() => isoLocal(new Date()));
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [categoriesList, setCategoriesList] = useState<string[]>(["Hardware", "Electrical", "Paints", "Plumbing", "General"]);

  // Scheduled Reports
  const [scheduledReports, setScheduledReports] = useState<ScheduledReport[]>([]);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [schedName, setSchedName] = useState("");
  const [schedType, setSchedType] = useState("Executive Summary");
  const [schedFreq, setSchedFreq] = useState("Daily");
  const [schedFormat, setSchedFormat] = useState("PDF");
  const [schedEmail, setSchedEmail] = useState("");
  const [schedTime, setSchedTime] = useState("08:00");

  const [liveReportData, setLiveReportData] = useState<any>(null);

  const fetchAllReportsData = async () => {
    try {
      let catalogue: any[] = [];
      const prodRes = await fetch("/api/products?limit=100000");
      if (prodRes.ok) {
        catalogue = await prodRes.json();
        setProducts(catalogue);
      }

      const custRes = await fetch("/api/customers");
      if (custRes.ok) {
        const custData = await custRes.json();
        setCustomers(custData);
      }

      const salesRes = await fetch("/api/sales?limit=100000");
      if (salesRes.ok) {
        const salesData = await salesRes.json();
        // A sale line carries only the product's cost price, so take the rest from the product list.
        const bySku = new Map(catalogue.map((p: any) => [p.sku, p]));
        const withProduct = (item: any) => ({
          ...item,
          product: {
            ...(bySku.get(item.productSku) || {
              id: item.productSku,
              name: item.productName,
              sku: item.productSku,
              category: "General",
              unit: "unit",
              stock: 0,
              minStock: 0,
            }),
            sellingPrice: item.sellingPrice, // the price it was actually sold at
            purchasePrice: item.product?.purchasePrice ?? bySku.get(item.productSku)?.purchasePrice ?? 0,
          },
        });
        const mappedSales = salesData.map((s: any) => ({
          id: s.id,
          invoiceNo: s.invoiceNo || s.invoiceNumber,
          isoDate: s.date,
          date: new Date(s.date).toLocaleString("en-IN", {
            day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true
          }),
          customerName: s.customer?.name || s.customerName || "Walk-in Customer",
          customerPhone: s.customer?.phone || s.customerPhone || "",
          subtotal: s.subtotal,
          discountAmount: s.discountAmount,
          cgst: s.cgst,
          sgst: s.sgst,
          total: s.total,
          paymentMode: s.paymentMode,
          items: s.items.map(withProduct)
        }));
        setInvoices(mappedSales);
      }

      const suppRes = await fetch("/api/suppliers");
      if (suppRes.ok) {
        const suppData = await suppRes.json();
        setSuppliers(suppData);
      }

      const movementsRes = await fetch("/api/inventory/transactions?limit=100000");
      if (movementsRes.ok) {
        const movementsData = await movementsRes.json();
        // With a limit the route wraps the rows in { transactions }
        setMovements(Array.isArray(movementsData) ? movementsData : movementsData.transactions || []);
      }

      const paymentsRes = await fetch("/api/payments");
      if (paymentsRes.ok) {
        const paymentsData = await paymentsRes.json();
        setCustomerPayments(paymentsData.filter((p: any) => p.direction === "Inward"));
        setSupplierPayments(paymentsData.filter((p: any) => p.direction === "Outward"));
      }

      const poRes = await fetch("/api/purchases");
      if (poRes.ok) {
        const poData = await poRes.json();
        setPurchaseOrders(poData);
      }

      const whRes = await fetch("/api/warehouses");
      if (whRes.ok) {
        const whData = await whRes.json();
        setWarehouses(Array.isArray(whData) ? whData : whData.data || []);
      }

      const catRes = await fetch("/api/categories?status=Active");
      if (catRes.ok) {
        const catData = await catRes.json();
        setCategoriesList(catData.map((c: any) => c.name));
      }
    } catch (err) {
      console.error("Failed to load reports master data:", err);
    }
  };

  // Load store data + live report from API
  useEffect(() => {
    setMounted(true);
    fetchAllReportsData();

    // Fetch live report data from DB
    const fetchReportData = async () => {
      try {
        const res = await fetch(`/api/reports?period=month`);
        if (res.ok) {
          const data = await res.json();
          // Inject live KPIs into a synthetic invoice if there is real DB data
          if (data.salesSummary && data.salesSummary.count > 0) {
            setLiveReportData(data);
          }
        }
      } catch (err) {
        console.error("Failed to fetch live report data:", err);
      }
    };
    fetchReportData();

    const savedScheds = localStorage.getItem("bm_scheduled_reports");
    if (savedScheds) {
      setScheduledReports(JSON.parse(savedScheds));
    } else {
      const defaultScheds = [
        { id: "sch-1", name: "Daily Sales Report", type: "Sales Analytics", frequency: "Daily", format: "Excel", email: "admin@billmaster.com", time: "20:00" },
        { id: "sch-2", name: "Weekly Stock Audit", type: "Inventory Analytics", frequency: "Weekly", format: "PDF", email: "warehouse@billmaster.com", time: "08:00" }
      ];
      setScheduledReports(defaultScheds);
      localStorage.setItem("bm_scheduled_reports", JSON.stringify(defaultScheds));
    }
  }, []);

  // Update dates when presets change, counting back from today
  useEffect(() => {
    if (datePreset === "Custom") return;
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    const start =
      datePreset === "Today" ? today
      : datePreset === "This Week" ? new Date(year, month, today.getDate() - ((today.getDay() + 6) % 7))
      : datePreset === "This Month" ? new Date(year, month, 1)
      : datePreset === "This Quarter" ? new Date(year, Math.floor(month / 3) * 3, 1)
      : new Date(year, 0, 1);
    setStartDate(isoLocal(start));
    setEndDate(isoLocal(today));
  }, [datePreset]);

  // Clean date YYYY-MM-DD
  const getCleanDate = dayOf;

  // Date Range Checker
  const isInDateRange = (itemDate: string) => {
    const clean = getCleanDate(itemDate);
    return clean >= startDate && clean <= endDate;
  };

  // Previous Period Date Finder
  const prevPeriod = useMemo(() => {
    const sDate = new Date(startDate);
    const eDate = new Date(endDate);
    const diffTime = Math.abs(eDate.getTime() - sDate.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    const prevEnd = new Date(sDate);
    prevEnd.setDate(prevEnd.getDate() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - diffDays + 1);

    const fmt = (d: Date) => d.toISOString().split("T")[0];
    return {
      start: fmt(prevStart),
      end: fmt(prevEnd)
    };
  }, [startDate, endDate]);

  const isInPrevDateRange = (itemDate: string) => {
    const clean = getCleanDate(itemDate);
    return clean >= prevPeriod.start && clean <= prevPeriod.end;
  };

  // Filtered lists
  const filteredInvoices = useMemo(() => invoices.filter(inv => isInDateRange(inv.isoDate)), [invoices, startDate, endDate]);
  const prevInvoices = useMemo(() => invoices.filter(inv => isInPrevDateRange(inv.isoDate)), [invoices, prevPeriod]);

  const filteredMovements = useMemo(() => movements.filter(mv => isInDateRange(mv.date)), [movements, startDate, endDate]);
  const filteredCustPayments = useMemo(() => customerPayments.filter(p => isInDateRange(p.date)), [customerPayments, startDate, endDate]);
  const filteredSuppPayments = useMemo(() => supplierPayments.filter(p => isInDateRange(p.date)), [supplierPayments, startDate, endDate]);

  // Peak sales hour calculations
  const salesHourlyDist = useMemo(() => {
    const hoursCount = Array(24).fill(0);
    filteredInvoices.forEach(inv => {
      const hour = new Date(inv.isoDate).getHours();
      if (!isNaN(hour)) hoursCount[hour] += 1;
    });

    let peakHour = -1;
    let maxCount = 0;
    hoursCount.forEach((count, hr) => {
      if (count > maxCount) {
        maxCount = count;
        peakHour = hr;
      }
    });

    if (peakHour === -1) return "No transactions";
    const startHr = peakHour;
    const endHr = (peakHour + 1) % 24;
    const formatHr = (h: number) => {
      const ampm = h >= 12 ? "PM" : "AM";
      const displayH = h % 12 === 0 ? 12 : h % 12;
      return `${displayH}:00 ${ampm}`;
    };
    return `${formatHr(startHr)} - ${formatHr(endHr)} (${maxCount} sales)`;
  }, [filteredInvoices]);

  // Dashboard Aggregated Summary Cards
  const summaryMetrics = useMemo(() => {
    const todaySales = invoices
      .filter(inv => getCleanDate(inv.isoDate) === isoLocal(new Date()))
      .reduce((sum, inv) => sum + inv.total, 0);

    const monthlySales = invoices
      .filter(inv => getCleanDate(inv.isoDate).startsWith(isoLocal(new Date()).substring(0, 7)))
      .reduce((sum, inv) => sum + inv.total, 0);

    let totalRevenue = 0;
    let totalCOGS = 0;
    filteredInvoices.forEach(inv => {
      totalRevenue += (inv.subtotal - inv.discountAmount);
      totalCOGS += inv.items.reduce((sum, item) => sum + (item.quantity * item.product.purchasePrice), 0);
    });
    const grossProfit = totalRevenue - totalCOGS;

    const outstandingCustomerCredit = customers.reduce((sum, c) => sum + (c.outstandingCredit || 0), 0);
    const outstandingSupplierDues = suppliers.reduce((sum, s) => sum + (s.outstandingPayable || 0), 0);
    const inventoryValue = products.reduce((sum, p) => sum + (p.purchasePrice * p.stock), 0);

    return {
      todaySales,
      monthlySales,
      grossProfit,
      outstandingCustomerCredit,
      outstandingSupplierDues,
      inventoryValue,
      totalRevenue,
      totalCOGS
    };
  }, [invoices, filteredInvoices, customers, suppliers, products]);

  // Financial Dashboard Slabs
  const financialMetrics = useMemo(() => {
    const revenue = filteredInvoices.reduce((sum, inv) => sum + (inv.subtotal - inv.discountAmount), 0);
    const taxCollected = filteredInvoices.reduce((sum, inv) => sum + (inv.cgst + inv.sgst), 0);
    const cogs = filteredInvoices.reduce((sum, inv) => {
      return sum + inv.items.reduce((itemSum, item) => itemSum + (item.quantity * item.product.purchasePrice), 0);
    }, 0);
    const grossProfit = revenue - cogs;
    const discountsGiven = filteredInvoices.reduce((sum, inv) => sum + inv.discountAmount, 0);
    const operatingExpenses = (revenue * 0.05) + discountsGiven; // Rent/Salary simulated
    const netProfit = grossProfit - operatingExpenses;

    const receivables = customers.reduce((sum, c) => sum + c.outstandingCredit, 0);
    const payables = suppliers.reduce((sum, s) => sum + s.outstandingPayable, 0);

    // Cash Flow Calculations
    // Inflow: Cash/UPI/Card Invoice Totals + Customer Khata Payments
    const cashSales = filteredInvoices
      .filter(i => i.paymentMode !== "Credit")
      .reduce((sum, i) => sum + i.total, 0);
    const customerCollections = filteredCustPayments.reduce((sum, p) => sum + p.amount, 0);
    const totalCashInflow = cashSales + customerCollections;

    // Outflow: Supplier Payments + Operating Overheads
    const supplierDisbursements = filteredSuppPayments.reduce((sum, p) => sum + p.amount, 0);
    const totalCashOutflow = supplierDisbursements + (revenue * 0.05); // Simulated utilities/rent outflow

    const netCashFlow = totalCashInflow - totalCashOutflow;

    return {
      revenue,
      taxCollected,
      cogs,
      grossProfit,
      discountsGiven,
      operatingExpenses,
      netProfit,
      receivables,
      payables,
      cashSales,
      customerCollections,
      totalCashInflow,
      supplierDisbursements,
      totalCashOutflow,
      netCashFlow
    };
  }, [filteredInvoices, customers, suppliers, filteredCustPayments, filteredSuppPayments]);

  // Executive Summary Metrics & Growth
  const executiveMetrics = useMemo(() => {
    // Current period revenue & profit
    const currRevenue = summaryMetrics.totalRevenue;
    const currProfit = summaryMetrics.grossProfit;

    // Previous period revenue & profit
    let prevRevenue = 0;
    let prevCOGS = 0;
    prevInvoices.forEach(inv => {
      prevRevenue += (inv.subtotal - inv.discountAmount);
      prevCOGS += inv.items.reduce((sum, item) => sum + (item.quantity * item.product.purchasePrice), 0);
    });
    const prevProfit = prevRevenue - prevCOGS;

    // Growth rates
    // null means there is nothing earlier to compare with
    const revenueGrowth = prevRevenue > 0 ? ((currRevenue - prevRevenue) / prevRevenue) * 100 : null;
    const profitGrowth = Math.abs(prevProfit) > 0 ? ((currProfit - prevProfit) / Math.abs(prevProfit)) * 100 : null;

    // Stock health: % of products not low stock
    const lowStockCount = products.filter(p => p.stock <= p.minStock).length;
    const totalProducts = products.length;
    const inventoryHealth = totalProducts > 0 ? ((totalProducts - lowStockCount) / totalProducts) * 100 : 100;

    // Credit risk score: percent of receivables that are NOT overdue/unpaid
    const overdueKhata = customers
      .filter(c => c.customerType === "Credit" && c.outstandingCredit > 0)
      .reduce((sum, c) => sum + c.outstandingCredit, 0);
    const totalReceivables = customers.reduce((sum, c) => sum + c.outstandingCredit, 0);
    const creditSafetyScore = totalReceivables > 0 ? Math.max(0, 100 - (overdueKhata / totalReceivables) * 80) : 100;

    // Business Health Score (calculated out of 100)
    // Profit margin weight: 30%, Stock Health: 25%, Credit Safety: 25%, Revenue Growth: 20%
    const margin = currRevenue > 0 ? (currProfit / currRevenue) * 100 : 15;
    const profitMarginScore = Math.min(100, Math.max(0, (margin / 20) * 100)); // 20% margin is perfect
    // With nothing to compare, growth counts as neutral
    const growthScore = Math.max(0, Math.min(100, 50 + (revenueGrowth ?? 0) * 3));

    const businessHealthScore = (profitMarginScore * 0.3) + (inventoryHealth * 0.25) + (creditSafetyScore * 0.25) + (growthScore * 0.2);

    return {
      businessHealthScore: Math.round(businessHealthScore),
      revenueGrowth,
      profitGrowth,
      inventoryHealth,
      creditSafetyScore,
      lowStockCount
    };
  }, [summaryMetrics, prevInvoices, products, customers]);

  // Sales Metrics
  const salesMetrics = useMemo(() => {
    const totalInvoices = filteredInvoices.length;
    const totalSalesAmount = filteredInvoices.reduce((sum, inv) => sum + inv.total, 0);
    const avgInvoiceValue = totalInvoices > 0 ? totalSalesAmount / totalInvoices : 0;

    const daySalesMap: Record<string, number> = {};
    filteredInvoices.forEach(inv => {
      const day = getCleanDate(inv.isoDate);
      daySalesMap[day] = (daySalesMap[day] || 0) + inv.total;
    });

    let bestDay = "N/A";
    let maxSales = 0;
    Object.entries(daySalesMap).forEach(([day, total]) => {
      if (total > maxSales) {
        maxSales = total;
        bestDay = day;
      }
    });

    return {
      totalInvoices,
      totalSalesAmount,
      avgInvoiceValue,
      bestSalesDay: bestDay !== "N/A" ? `${bestDay} (${fmtINR(maxSales)})` : "N/A"
    };
  }, [filteredInvoices]);

  // Product Analytics
  const productReports = useMemo(() => {
    const productSales: Record<string | number, { product: Product; qtySold: number; revenue: number; profit: number }> = {};

    filteredInvoices.forEach(inv => {
      inv.items.forEach(item => {
        const prod = item.product;
        if (!productSales[prod.id]) {
          productSales[prod.id] = { product: prod, qtySold: 0, revenue: 0, profit: 0 };
        }
        const lineQty = item.quantity;
        const lineRevenue = (prod.sellingPrice * (1 - (item.discountPercent || 0) / 100)) * lineQty;
        const lineCost = prod.purchasePrice * lineQty;
        const lineProfit = lineRevenue - lineCost;

        productSales[prod.id].qtySold += lineQty;
        productSales[prod.id].revenue += lineRevenue;
        productSales[prod.id].profit += lineProfit;
      });
    });

    const activeList = Object.values(productSales);
    const topSelling = [...activeList].sort((a, b) => b.qtySold - a.qtySold);
    const mostProfitable = [...activeList].sort((a, b) => b.profit - a.profit);

    // Dead Stock Analysis (stock > 0 but sold = 0, sorted by capital locked up)
    const deadStock = products
      .filter(p => !productSales[p.id] && p.stock > 0)
      .map(p => ({
        product: p,
        capitalLocked: p.stock * p.purchasePrice
      }))
      .sort((a, b) => b.capitalLocked - a.capitalLocked);

    const slowMoving = products
      .filter(p => !productSales[p.id] || productSales[p.id].qtySold < 5)
      .map(p => ({
        product: p,
        qtySold: productSales[p.id]?.qtySold || 0,
        revenue: productSales[p.id]?.revenue || 0,
        profit: productSales[p.id]?.profit || 0
      }))
      .sort((a, b) => b.product.stock - a.product.stock);

    const lowStock = products.filter(p => p.stock <= p.minStock).sort((a, b) => a.stock - b.stock);

    const expiring = products
      .filter(p => p.expiryDate && p.expiryDate !== "N/A" && p.expiryDate !== "")
      .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());

    return {
      topSelling,
      slowMoving,
      mostProfitable,
      lowStock,
      expiring,
      deadStock
    };
  }, [filteredInvoices, products]);

  // Customer Analytics
  const customerReports = useMemo(() => {
    const customerPurchases: Record<string, { customerName: string; phone: string; count: number; total: number }> = {};

    filteredInvoices.forEach(inv => {
      const phone = inv.customerPhone;
      if (!customerPurchases[phone]) {
        customerPurchases[phone] = { customerName: inv.customerName, phone, count: 0, total: 0 };
      }
      customerPurchases[phone].count += 1;
      customerPurchases[phone].total += inv.total;
    });

    const topCustomers = Object.values(customerPurchases).sort((a, b) => b.total - a.total);

    // Credit Outstanding Rankings
    const creditRankings = [...customers]
      .filter(c => c.outstandingCredit > 0)
      .sort((a, b) => b.outstandingCredit - a.outstandingCredit);

    // Overdue accounts
    const overdueCustomers = customers
      .filter(c => c.customerType === "Credit" && c.outstandingCredit > 0)
      .sort((a, b) => b.outstandingCredit - a.outstandingCredit);

    // Collection performance ratio
    const totalPaymentsReceived = filteredCustPayments.reduce((sum, p) => sum + p.amount, 0);
    const creditSalesTotal = filteredInvoices
      .filter(i => i.paymentMode === "Credit")
      .reduce((sum, i) => sum + i.total, 0);
    const collectionRatio = creditSalesTotal > 0 ? (totalPaymentsReceived / creditSalesTotal) * 100 : 100;

    // Customer purchase frequencies
    const purchaseFrequencies = customers.map(c => {
      // Find all invoices
      const count = invoices.filter(i => i.customerPhone === c.phone).length;
      let label = "Inactive";
      if (count >= 8) label = "Daily/Very Regular";
      else if (count >= 4) label = "Weekly regulars";
      else if (count >= 2) label = "Monthly Regular";
      else if (count === 1) label = "Occasional / New";

      return {
        customer: c,
        invoicesCount: count,
        frequency: label
      };
    }).sort((a, b) => b.invoicesCount - a.invoicesCount);

    return {
      topCustomers,
      creditRankings,
      overdueCustomers,
      totalPaymentsReceived,
      creditSalesTotal,
      collectionRatio,
      purchaseFrequencies
    };
  }, [filteredInvoices, customers, filteredCustPayments, invoices]);

  // Supplier Analytics
  const supplierReports = useMemo(() => {
    const supplierPurchases: Record<string, { supplierName: string; phone: string; volume: number; count: number }> = {};

    purchaseOrders
      .filter(po => po.status !== "Cancelled" && po.status !== "Rejected" && isInDateRange(po.orderDate))
      .forEach(po => {
        const sup = suppliers.find(s => String(s.id) === String(po.supplierId));
        if (!sup) return;
        const key = String(sup.id);
        if (!supplierPurchases[key]) {
          supplierPurchases[key] = { supplierName: sup.name, phone: sup.phone, volume: 0, count: 0 };
        }
        supplierPurchases[key].volume += Number(po.total);
        supplierPurchases[key].count += 1;
      });

    const topSuppliers = Object.entries(supplierPurchases)
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => b.volume - a.volume);

    const outstandingPayables = suppliers
      .filter(s => s.outstandingPayable > 0)
      .sort((a, b) => b.outstandingPayable - a.outstandingPayable);

    // Supplier scores (Simulated based on Completed vs Rejected purchase orders)
    const supplierPerformance = suppliers.map(s => {
      const pos = purchaseOrders.filter(po => po.supplierId === s.id);
      const total = pos.length;
      const completed = pos.filter(po => po.status === "Completed").length;
      const cancelled = pos.filter(po => po.status === "Cancelled" || po.status === "Rejected").length;
      
      let score = 95; // base score
      if (total > 0) {
        score = (completed / total) * 100 - (cancelled * 10);
      }
      score = Math.max(60, Math.min(100, Math.round(score)));

      let rating = "Excellent";
      if (score < 75) rating = "Critical / Review";
      else if (score < 90) rating = "Average";

      return {
        supplier: s,
        score,
        rating,
        totalOrders: total
      };
    });

    return {
      topSuppliers,
      outstandingPayables,
      supplierPerformance
    };
  }, [suppliers, purchaseOrders, startDate, endDate]);

  // Inventory Analytics
  const inventoryReports = useMemo(() => {
    const categoryValuation: Record<string, { count: number; stock: number; costVal: number; retailVal: number }> = {};
    products.forEach(p => {
      if (!categoryValuation[p.category]) {
        categoryValuation[p.category] = { count: 0, stock: 0, costVal: 0, retailVal: 0 };
      }
      categoryValuation[p.category].count += 1;
      categoryValuation[p.category].stock += p.stock;
      categoryValuation[p.category].costVal += p.stock * p.purchasePrice;
      categoryValuation[p.category].retailVal += p.stock * p.sellingPrice;
    });

    const categoryValuationList = Object.entries(categoryValuation).map(([name, data]) => ({
      name,
      ...data
    }));

    // Inventory Turnover Rate: Annualized COGS / Current Inventory Value
    // Days in date range
    const sDate = new Date(startDate);
    const eDate = new Date(endDate);
    const daysDiff = Math.max(1, Math.ceil(Math.abs(eDate.getTime() - sDate.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    
    const annualizedCOGS = financialMetrics.cogs * (365 / daysDiff);
    const currentInventoryVal = products.reduce((sum, p) => sum + (p.purchasePrice * p.stock), 0);
    const turnoverRate = currentInventoryVal > 0 ? (annualizedCOGS / currentInventoryVal) : 0;

    let purchaseInQty = 0;
    let salesOutQty = 0;
    let adjustmentQty = 0;
    let returnQty = 0;
    let transferQty = 0;

    filteredMovements.forEach(mv => {
      const q = Math.abs(mv.quantity);
      if (mv.type === "Purchase") purchaseInQty += q;
      else if (mv.type === "Sale") salesOutQty += q;
      else if (mv.type === "Adjustment") adjustmentQty += q;
      else if (mv.type === "Return") returnQty += q;
      else if (mv.type === "Transfer") transferQty += q;
    });

    return {
      categoryValuationList,
      turnoverRate,
      movementsSummary: {
        purchaseInQty,
        salesOutQty,
        adjustmentQty,
        returnQty,
        transferQty
      }
    };
  }, [products, filteredMovements, startDate, endDate, financialMetrics.cogs]);

  // SVG Chart data
  const dailySalesTrendData = useMemo(() => {
    const days: string[] = [];
    const sales: number[] = [];
    const counts: number[] = [];

    const end = new Date(endDate);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(end);
      d.setDate(d.getDate() - i);
      const str = d.toISOString().split("T")[0];
      days.push(str);

      const dayInvoices = invoices.filter(inv => getCleanDate(inv.isoDate) === str);
      const daySales = dayInvoices.reduce((sum, inv) => sum + inv.total, 0);
      sales.push(daySales);
      counts.push(dayInvoices.length);
    }

    return { days, sales, counts };
  }, [invoices, endDate]);

  const monthlyTrendData = useMemo(() => {
    const now = new Date();
    const keys = Array.from({ length: 12 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - 11 + i, 1));
    const months = keys.map(d => `${d.toLocaleDateString("en-US", { month: "short" })} ${String(d.getFullYear()).slice(2)}`);

    const values = keys.map(d => {
      const month = isoLocal(d).substring(0, 7);
      return invoices.filter(inv => getCleanDate(inv.isoDate).startsWith(month)).reduce((sum, inv) => sum + inv.total, 0);
    });
    const purchaseValues = keys.map(d => {
      const month = isoLocal(d).substring(0, 7);
      return purchaseOrders
        .filter(po => getCleanDate(po.orderDate).startsWith(month) && po.status !== "Cancelled" && po.status !== "Rejected")
        .reduce((sum, po) => sum + Number(po.total), 0);
    });

    return { months, values, purchaseValues };
  }, [invoices, purchaseOrders]);

  // Purchase order value for each of the same seven days (cancelled and rejected orders excluded)
  const dailyPurchases = useMemo(
    () =>
      dailySalesTrendData.days.map(day =>
        purchaseOrders
          .filter(po => getCleanDate(po.orderDate) === day && po.status !== "Cancelled" && po.status !== "Rejected")
          .reduce((sum, po) => sum + Number(po.total), 0)
      ),
    [dailySalesTrendData, purchaseOrders]
  );

  // Export reports mapping
  const handleExportCSV = (excelMode = false) => {
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let filename = "report";

    if (activeTab === "products") {
      headers = ["Product Name", "SKU", "Category", "Quantity Sold", "Revenue (₹)", "Profit (₹)", "Stock Count"];
      rows = productReports.topSelling.map(item => [
        item.product.name,
        item.product.sku,
        item.product.category,
        item.qtySold,
        item.revenue.toFixed(2),
        item.profit.toFixed(2),
        item.product.stock
      ]);
      filename = "products_sales_analytics";
    } else if (activeTab === "sales") {
      headers = ["Invoice No", "Date", "Customer Name", "Customer Phone", "Subtotal (₹)", "Discount (₹)", "GST (₹)", "Total (₹)", "Payment Mode"];
      rows = filteredInvoices.map(inv => [
        inv.invoiceNo,
        inv.date,
        inv.customerName,
        inv.customerPhone,
        inv.subtotal.toFixed(2),
        inv.discountAmount.toFixed(2),
        (inv.cgst + inv.sgst).toFixed(2),
        inv.total.toFixed(2),
        inv.paymentMode
      ]);
      filename = "sales_invoice_log";
    } else if (activeTab === "customers") {
      headers = ["Customer Name", "Phone", "Outstanding Credit (₹)", "Credit Limit (₹)", "Frequencies"];
      rows = customerReports.purchaseFrequencies.map(f => [
        f.customer.name,
        f.customer.phone,
        f.customer.outstandingCredit.toFixed(2),
        f.customer.creditLimit.toFixed(2),
        f.frequency
      ]);
      filename = "customers_khata_analytics";
    } else if (activeTab === "suppliers") {
      headers = ["Supplier Name", "Phone", "Total Purchases (₹)", "Outstanding Payable (₹)", "Performance Score"];
      rows = supplierReports.supplierPerformance.map(sp => [
        sp.supplier.name,
        sp.supplier.phone,
        sp.supplier.totalPurchases.toFixed(2),
        sp.supplier.outstandingPayable.toFixed(2),
        `${sp.score}% (${sp.rating})`
      ]);
      filename = "suppliers_ledger_analytics";
    } else if (activeTab === "inventory") {
      headers = ["Category", "Unique Products", "Available Units", "Cost Value (₹)", "Retail Value (₹)"];
      rows = inventoryReports.categoryValuationList.map(cat => [
        cat.name,
        cat.count,
        cat.stock,
        cat.costVal.toFixed(2),
        cat.retailVal.toFixed(2)
      ]);
      filename = "inventory_valuation_matrix";
    } else {
      headers = ["Financial metric", "Debit / Cost (₹)", "Credit / Revenue (₹)"];
      rows = [
        ["Total Revenue", 0, financialMetrics.revenue.toFixed(2)],
        ["Cost of Goods Sold (COGS)", financialMetrics.cogs.toFixed(2), 0],
        ["Gross Profit Margin", 0, financialMetrics.grossProfit.toFixed(2)],
        ["Discounts Granted", financialMetrics.discountsGiven.toFixed(2), 0],
        ["Overhead Expenses (Simulated)", financialMetrics.operatingExpenses.toFixed(2), 0],
        ["Net EBITDA Profit", 0, financialMetrics.netProfit.toFixed(2)],
        ["Customer Collections (Cash Inflow)", 0, financialMetrics.customerCollections.toFixed(2)],
        ["Supplier Disbursements (Cash Outflow)", financialMetrics.supplierDisbursements.toFixed(2), 0],
        ["Net Cash Flow position", 0, financialMetrics.netCashFlow.toFixed(2)]
      ];
      filename = "cashflow_financial_statement";
    }

    const delimiter = excelMode ? ";" : ",";
    const csvContent = [headers, ...rows].map(e => e.map(val => `"${String(val).replace(/"/g, '""')}"`).join(delimiter)).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `${filename}_${startDate}_to_${endDate}.${excelMode ? "xls" : "csv"}`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  // Schedule Save handler
  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim() || !schedEmail.trim()) {
      alert("Please provide a name and recipient email.");
      return;
    }
    const newSched: ScheduledReport = {
      id: `sch-${Date.now()}`,
      name: schedName.trim(),
      type: schedType,
      frequency: schedFreq,
      format: schedFormat,
      email: schedEmail.trim(),
      time: schedTime
    };

    const updated = [...scheduledReports, newSched];
    setScheduledReports(updated);
    localStorage.setItem("bm_scheduled_reports", JSON.stringify(updated));

    // Reset fields
    setSchedName("");
    setSchedEmail("");
    setShowScheduleModal(false);
    alert(`Report schedule "${newSched.name}" saved successfully!`);
  };

  const handleDeleteSchedule = (id: string) => {
    if (confirm("Are you sure you want to delete this schedule?")) {
      const updated = scheduledReports.filter(s => s.id !== id);
      setScheduledReports(updated);
      localStorage.setItem("bm_scheduled_reports", JSON.stringify(updated));
    }
  };

  if (!mounted) {
    return (
      <SidebarLayout>
        <div className="p-8 flex items-center justify-center h-64">
          <div className="flex flex-col items-center gap-3 text-slate-400">
            <RefreshCw size={28} className="animate-spin text-brand" />
            <p className="text-sm font-semibold">Loading reports data…</p>
          </div>
        </div>
      </SidebarLayout>
    );
  }

  const matchesProduct = (item: { product: Product }) =>
    (categoryFilter === "All" || item.product.category === categoryFilter) &&
    item.product.name.toLowerCase().includes(searchQuery.toLowerCase());

  const dayText = (day: string) =>
    new Date(`${day}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  const dayLabels = dailySalesTrendData.days.map(dayText);

  const healthCards: { label: string; value: string; tone?: string; icon: React.ElementType }[] = [
    { label: "Health Score", value: String(executiveMetrics.businessHealthScore), icon: Gauge },
    ...([
      ["Revenue Growth", executiveMetrics.revenueGrowth, TrendingUp],
      ["Margin Growth", executiveMetrics.profitGrowth, Layers],
    ] as const).map(([label, growth, icon]) => ({
      label,
      icon,
      value: growth === null ? "No earlier sales" : `${growth >= 0 ? "▲" : "▼"} ${Math.abs(growth).toFixed(1)}%`,
      tone: growth === null ? styles.none : growth >= 0 ? styles.up : styles.down,
    })),
    { label: "Stock Health", value: `${executiveMetrics.inventoryHealth.toFixed(0)}%`, icon: Package },
    { label: "Credit Safety", value: `${executiveMetrics.creditSafetyScore.toFixed(0)}%`, icon: ShieldCheck },
  ];

  const tabIcons: Record<ActiveTab, React.ElementType> = {
    overview: LayoutGrid,
    sales: BarChart3,
    products: Package,
    customers: Users,
    suppliers: Truck,
    inventory: Layers,
    financials: Wallet,
  };

  const summaryStrip: { label: string; value: number; tone?: string; icon: React.ElementType }[] = [
    { label: "Today's Sales", value: summaryMetrics.todaySales, icon: ShoppingCart },
    { label: "Monthly Sales", value: summaryMetrics.monthlySales, icon: Wallet },
    { label: "Gross Profit", value: summaryMetrics.grossProfit, tone: summaryMetrics.grossProfit < 0 ? styles.down : undefined, icon: BarChart3 },
    { label: "Customer Khata", value: summaryMetrics.outstandingCustomerCredit, tone: styles.amber, icon: Users },
    { label: "Supplier Payables", value: summaryMetrics.outstandingSupplierDues, tone: styles.down, icon: CreditCard },
    { label: "Inventory Value", value: summaryMetrics.inventoryValue, icon: Layers },
  ];
  const signed = (n: number) => `${n < 0 ? "- " : ""}${fmtINR(n)}`;
  const estimate = <span className={`${styles.chip} ${styles.chipWarn}`}>Estimate</span>;
  const deadCapital = productReports.deadStock.reduce((sum, d) => sum + d.capitalLocked, 0);
  const warehouseUnits = warehouses.reduce((sum, w) => sum + (w.totalQuantity || 0), 0);

  const pnlLine = (label: React.ReactNode, value: string, className = "") => (
    <div className={`${styles.line} ${className}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );

  return (
    <SidebarLayout>
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          aside, header, .no-print {
            display: none !important;
          }
          .flex-1 {
            overflow: visible !important;
          }
          body {
            background-color: white !important;
            color: black !important;
          }
        }
      ` }} />

      <div className={styles.root}>

        {/* ── Header ── */}
        <div className={`${styles.top} print:hidden`}>
          <div className={styles.title}>
            <span className={styles.icon}><BarChart3 size={16} /></span>
            <div>
              <h1>Reports &amp; Analytics</h1>
              <p>{storeData?.name || "Store"} ({storeData?.businessType || "Retail"}) &nbsp;·&nbsp; GST: {storeData?.gstNumber || "N/A"}</p>
            </div>
          </div>
          <div className={styles.tools}>
            <select value={datePreset} onChange={e => setDatePreset(e.target.value as DatePreset)} aria-label="Date range" className={styles.button}>
              <option>Today</option>
              <option>This Week</option>
              <option>This Month</option>
              <option>This Quarter</option>
              <option>This Year</option>
              <option>Custom</option>
            </select>
            <input type="date" aria-label="Start date" value={startDate} onChange={e => { setStartDate(e.target.value); setDatePreset("Custom"); }} className={styles.button} />
            <span>to</span>
            <input type="date" aria-label="End date" value={endDate} onChange={e => { setEndDate(e.target.value); setDatePreset("Custom"); }} className={styles.button} />
            <button onClick={() => setShowScheduleModal(true)} className={styles.button}>
              <Clock size={13} /> Schedule
            </button>
            <button onClick={handlePrint} className={styles.button} title="Print Dashboard PDF">
              <Download size={13} /> PDF
            </button>
            <button onClick={() => handleExportCSV(true)} className={styles.button} title="Export for Microsoft Excel">
              <Download size={13} /> Excel
            </button>
            <button onClick={() => handleExportCSV(false)} className={styles.button} title="Export standard CSV file">
              <Download size={13} /> CSV
            </button>
            <a href="/reports/purchase-analytics" className={`${styles.button} ${styles.primary}`}>
              <Plus size={13} /> Purchase Reports Suite
            </a>
          </div>
        </div>

        {/* Print-only Metadata Header */}
        <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-6 leading-normal font-sans">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-3">
              {storeData?.logo && (
                <img src={storeData.logo} alt="Store Logo" className="w-12 h-12 object-cover rounded" />
              )}
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide text-slate-900">
                  {storeData?.name || "Store"} - {tabs.find(t => t.id === activeTab)?.label || "Business Report"}
                </h1>
                <p className="text-slate-500 text-[10px] font-bold">
                  {storeData?.address || "N/A"} | TEL: {storeData?.phone || "N/A"} | GSTIN: {storeData?.gstNumber || "N/A"} | Currency: {storeData?.currency || "INR"} | Web: {storeData?.website || "N/A"}
                </p>
                <p className="text-[10px] text-slate-500 font-semibold mt-0.5">
                  Period: {startDate} to {endDate}
                </p>
              </div>
            </div>
            <div className="text-right text-[10px] text-slate-600 font-medium space-y-0.5 font-mono">
              <p><b>Generated By:</b> {currentUser?.name || "Unknown User"} ({currentUser?.role?.name || "Unknown Role"})</p>
              <p><b>Created By:</b> {storeData?.name || "Store"}</p>
              <p><b>Approved By:</b> {currentUser?.name || "Unknown User"}</p>
              <p><b>Date Generated:</b> {new Date().toLocaleString("en-IN")}</p>
            </div>
          </div>
        </div>

        {/* ── Business health, shown above every tab ── */}
        <div className={styles.kpis}>
          {healthCards.map(({ label, value, tone, icon: Icon }) => (
            <div key={label} className={`${styles.card} ${styles.kpi}`}>
              <span className={styles.icon}><Icon size={15} strokeWidth={1.8} /></span>
              <span className={styles.kpiText}>
                <small>{label}</small>
                <b className={tone}>{value}</b>
              </span>
            </div>
          ))}
        </div>

        <div className={styles.tabs} role="tablist">
          {tabs.map(tab => {
            const Icon = tabIcons[tab.id];
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => { setActiveTab(tab.id); setSearchQuery(""); }}
              >
                <Icon size={13} strokeWidth={1.8} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 1. EXECUTIVE DASHBOARD */}
        {activeTab === "overview" && (
          <>
            <div className={`${styles.card} ${styles.strip}`}>
              {summaryStrip.map(({ label, value, tone, icon: Icon }) => (
                <div key={label}>
                  <span className={styles.icon}><Icon size={15} strokeWidth={1.8} /></span>
                  <span>
                    <b className={tone}>{signed(value)}</b>
                    <small>{label}</small>
                  </span>
                </div>
              ))}
            </div>

            <Row cols="minmax(0, 1.8fr) minmax(0, 1fr)">
              <Panel title="Sales Velocity & Volume" icon={BarChart3} size="tall" sub={`Last 7 days ending ${endDate}`} extra={<span className={styles.chip}>7-Day Area View</span>}>
                <AreaChart label="Sales over the last 7 days" labels={dayLabels} values={dailySalesTrendData.sales} describe={fmtINR} />
              </Panel>
              <Panel title="Inventory Allocation" icon={Layers} size="tall" sub="Valuation cost and percentage allocation">
                <ValueDonut
                  items={inventoryReports.categoryValuationList.map(c => ({ name: c.name, value: c.costVal }))}
                  total={summaryMetrics.inventoryValue}
                  caption="Total Value"
                  format={fmtINR}
                />
                <div className={styles.note}>Turnover rate is <b>{inventoryReports.turnoverRate.toFixed(2)}x</b> per annum.</div>
              </Panel>
            </Row>

            <Row cols="minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.25fr)">
              <Panel
                title="Sales vs Purchase"
                icon={BarChart3}
                extra={
                  <span className={styles.keys}>
                    <span><i className={styles.dot} style={{ background: "#5636E8" }} />Sales</span>
                    <span><i className={styles.dot} style={{ background: "#2FC58B" }} />Purchase</span>
                  </span>
                }
              >
                <BarsChart
                  label="Sales and purchase orders over the last 7 days"
                  labels={dailySalesTrendData.days.map(d => d.substring(8))}
                  series={[{ values: dailySalesTrendData.sales, color: "#5636E8" }, { values: dailyPurchases, color: "#2FC58B" }]}
                  describe={i => `${dayLabels[i]} · sold ${fmtINR(dailySalesTrendData.sales[i])} · bought ${fmtINR(dailyPurchases[i])}`}
                />
              </Panel>
              <Panel title="Top Performing Products" icon={Award}>
                <DataTable
                  columns={[{ head: "Product" }, { head: "Sales Value", align: "right" }, { head: "Qty", align: "right" }]}
                  rows={[...productReports.topSelling]
                    .sort((a, b) => b.revenue - a.revenue)
                    .slice(0, 5)
                    .map(item => ({ key: item.product.id, cells: [item.product.name, fmtINR(item.revenue), item.qtySold] }))}
                />
              </Panel>
              <Panel title="Recent Transactions" icon={List}>
                <DataTable
                  columns={[{ head: "Invoice No" }, { head: "Customer" }, { head: "Amount", align: "right" }, { head: "Date & Time" }]}
                  rows={filteredInvoices.slice(0, 5).map(inv => ({
                    key: inv.id,
                    cells: [
                      <a key="a" href={`/receipts/${inv.id}`} target="_blank" rel="noreferrer"><b>{inv.invoiceNo}</b></a>,
                      inv.customerName,
                      fmtINR(inv.total),
                      new Date(inv.isoDate).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true }),
                    ],
                  }))}
                />
              </Panel>
            </Row>

            <Row cols="repeat(3, minmax(0, 1fr))">
              <Panel title="Stock Shortages" icon={AlertTriangle} extra={<span className={`${styles.chip} ${styles.chipBad}`}>{productReports.lowStock.length} items</span>}>
                <div className={styles.list}>
                  {productReports.lowStock.slice(0, 4).map(p => (
                    <div key={p.id} className={styles.item}>
                      <span><b>{p.name}</b><small>Stock: {p.stock} / {p.minStock} {p.unit}</small></span>
                      <span className={`${styles.chip} ${styles.chipBad}`}>Low</span>
                    </div>
                  ))}
                  {productReports.lowStock.length === 0 && <p className={styles.empty}>All product stocks healthy.</p>}
                </div>
              </Panel>
              <Panel title="Overdue Customer Credit" icon={Users} extra={<span className={`${styles.chip} ${styles.chipWarn}`}>{customerReports.overdueCustomers.length} accounts</span>}>
                <div className={styles.list}>
                  {customerReports.overdueCustomers.slice(0, 4).map(c => (
                    <div key={c.id} className={styles.item}>
                      <span><b>{c.name}</b><small>Phone: {c.phone}</small></span>
                      <b className={styles.down}>{fmtINR(c.outstandingCredit)}</b>
                    </div>
                  ))}
                  {customerReports.overdueCustomers.length === 0 && <p className={styles.empty}>No overdue credit accounts.</p>}
                </div>
              </Panel>
              <Panel
                title="Automated Schedules"
                icon={Clock}
                extra={<button onClick={() => setShowScheduleModal(true)} className={`${styles.chip} print:hidden`}>+ Add Schedule</button>}
              >
                <div className={styles.list}>
                  {scheduledReports.map(s => (
                    <div key={s.id} className={styles.item}>
                      <span><b>{s.name}</b><small>{s.frequency} @ {s.time} ({s.format})</small></span>
                      <button onClick={() => handleDeleteSchedule(s.id)} aria-label={`Delete schedule ${s.name}`}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  {scheduledReports.length === 0 && <p className={styles.empty}>No scheduled reports saved.</p>}
                </div>
                <div className={styles.note}>Saved on this computer. Emails are not sent yet.</div>
              </Panel>
            </Row>
          </>
        )}

        {/* 2. SALES ANALYTICS */}
        {activeTab === "sales" && (
          <>
            <StatCards
              stats={[
                { label: "Invoice Volume", value: `${salesMetrics.totalInvoices} Invoices`, icon: FileText },
                { label: "Average Ticket Value", value: fmtINR(salesMetrics.avgInvoiceValue), icon: Wallet },
                { label: "Best Sales Date", value: salesMetrics.bestSalesDay, icon: TrendingUp },
                { label: "Peak Checkout Hour", value: salesHourlyDist, icon: Clock },
              ]}
            />
            <Row cols="repeat(2, minmax(0, 1fr))">
              <Panel title="Checkout Transaction Counts" icon={BarChart3} sub="Invoices processed over the last 7 days" extra={<span className={styles.chip}>7-Day Count Line</span>}>
                <AreaChart label="Invoices per day" whole labels={dayLabels} values={dailySalesTrendData.counts} describe={v => `${v} Invoices`} />
              </Panel>
              <Panel title="Monthly Turnover" icon={BarChart3} sub="Revenue by month" extra={<span className={styles.chip}>Last 12 months</span>}>
                <BarsChart
                  label="Revenue by month"
                  highlightLast
                  labels={monthlyTrendData.months.map(m => m.split(" ")[0])}
                  series={[{ values: monthlyTrendData.values, color: "#5636E8" }]}
                  describe={i => `${monthlyTrendData.months[i]} · ${fmtINR(monthlyTrendData.values[i])}`}
                />
              </Panel>
            </Row>
            <Row>
              <Panel title="Period Invoices Log" icon={List} size="auto" extra={<SearchBox value={searchQuery} onChange={setSearchQuery} placeholder="Search invoices..." />}>
                <DataTable
                  columns={[
                    { head: "Invoice #" }, { head: "Date" }, { head: "Customer" },
                    { head: "Subtotal", align: "right" }, { head: "Discount", align: "right" },
                    { head: "Tax (GST)", align: "right" }, { head: "Grand Total", align: "right" },
                  ]}
                  rows={filteredInvoices
                    .filter(inv =>
                      inv.invoiceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
                      inv.customerName.toLowerCase().includes(searchQuery.toLowerCase())
                    )
                    .map(inv => ({
                      key: inv.id,
                      cells: [
                        <b key="n">{inv.invoiceNo}</b>, inv.date, inv.customerName,
                        `₹${inv.subtotal.toFixed(2)}`, `₹${inv.discountAmount.toFixed(2)}`,
                        `₹${(inv.cgst + inv.sgst).toFixed(2)}`, <b key="t">₹{inv.total.toFixed(2)}</b>,
                      ],
                    }))}
                />
              </Panel>
            </Row>
          </>
        )}

        {/* 3. PRODUCT ANALYTICS */}
        {activeTab === "products" && (
          <>
            <div className={`${styles.card} ${styles.filters}`}>
              <div className={styles.pills}>
                {["All", ...categoriesList].map(cat => (
                  <button key={cat} aria-pressed={categoryFilter === cat} onClick={() => setCategoryFilter(cat)}>{cat}</button>
                ))}
              </div>
              <SearchBox value={searchQuery} onChange={setSearchQuery} placeholder="Search products..." />
            </div>
            <Row cols="repeat(2, minmax(0, 1fr))">
              <Panel title="Top Selling Catalog" icon={Award}>
                <DataTable
                  columns={[{ head: "Product" }, { head: "Qty Sold", align: "center" }, { head: "Revenue", align: "right" }, { head: "Net Margin", align: "right" }]}
                  rows={productReports.topSelling.filter(matchesProduct).map(item => ({
                    key: item.product.id,
                    cells: [
                      <b key="n">{item.product.name}</b>, `${item.qtySold} ${item.product.unit}s`,
                      `₹${item.revenue.toFixed(0)}`, <b key="p" className={styles.up}>₹{item.profit.toFixed(0)}</b>,
                    ],
                  }))}
                />
              </Panel>
              <Panel title="Highest Margin Drivers" icon={TrendingUp}>
                <DataTable
                  columns={[{ head: "Product" }, { head: "Category" }, { head: "Profit Amount", align: "right" }, { head: "Margin %", align: "right" }]}
                  rows={productReports.mostProfitable.filter(matchesProduct).map(item => ({
                    key: item.product.id,
                    cells: [
                      <b key="n">{item.product.name}</b>, item.product.category,
                      <b key="p" className={styles.up}>₹{item.profit.toFixed(0)}</b>,
                      `${item.revenue > 0 ? ((item.profit / item.revenue) * 100).toFixed(0) : "0"}%`,
                    ],
                  }))}
                />
              </Panel>
            </Row>
            <Row cols="repeat(2, minmax(0, 1fr))">
              <Panel title="Stock Shortages" icon={AlertTriangle}>
                <DataTable
                  empty="All product stocks healthy."
                  columns={[{ head: "Product Name" }, { head: "Current Stock", align: "right" }, { head: "Alert Level", align: "right" }]}
                  rows={productReports.lowStock.slice(0, 6).map(p => ({
                    key: p.id,
                    cells: [<b key="n">{p.name}</b>, <b key="s" className={styles.down}>{p.stock} {p.unit}s</b>, `${p.minStock} ${p.unit}s`],
                  }))}
                />
              </Panel>
              <Panel title="Expiring Stock Batches" icon={Clock}>
                <DataTable
                  empty="No batches with an expiry date."
                  columns={[{ head: "Product Name" }, { head: "Batch No" }, { head: "Expiry Date", align: "right" }]}
                  rows={productReports.expiring.slice(0, 6).map(p => ({
                    key: p.id,
                    cells: [<b key="n">{p.name}</b>, p.batchNo, <b key="e">{p.expiryDate}</b>],
                  }))}
                />
              </Panel>
            </Row>
          </>
        )}

        {/* 4. CUSTOMER ANALYTICS */}
        {activeTab === "customers" && (
          <>
            <StatCards
              stats={[
                { label: "Collection Performance", value: `${customerReports.collectionRatio.toFixed(1)}%`, note: "Khata payments received vs sales", icon: Gauge, tone: styles.up },
                { label: "Outstanding Khata Debt", value: fmtINR(financialMetrics.receivables), note: "Total customer credits outstanding", icon: Wallet, tone: styles.down },
                { label: "Active Credit Accounts", value: `${customerReports.overdueCustomers.length} Accounts`, note: "Customers with non-zero balances", icon: Users },
              ]}
            />
            <Row cols="minmax(0, 1.8fr) minmax(0, 1fr)">
              <Panel title="Top Customers (Sales Volume)" icon={Award}>
                <DataTable
                  columns={[{ head: "Customer" }, { head: "Phone" }, { head: "Invoices Count", align: "center" }, { head: "Total Purchases", align: "right" }]}
                  rows={customerReports.topCustomers.slice(0, 8).map((c, i) => ({
                    key: i,
                    cells: [<b key="n">{c.customerName}</b>, c.phone, `${c.count} sales`, <b key="t">₹{c.total.toFixed(2)}</b>],
                  }))}
                />
              </Panel>
              <Panel title="Outstanding Credit Rankings" icon={Wallet}>
                <DataTable
                  empty="No customer owes money."
                  columns={[{ head: "Customer" }, { head: "Credit Balance", align: "right" }]}
                  rows={customerReports.creditRankings.slice(0, 8).map(c => ({
                    key: c.id,
                    cells: [<b key="n">{c.name}</b>, <b key="b" className={styles.down}>₹{c.outstandingCredit.toFixed(2)}</b>],
                  }))}
                />
              </Panel>
            </Row>
            <Row>
              <Panel title="Customer Purchase Frequency Matrix" icon={List} size="auto">
                <DataTable
                  columns={[{ head: "Customer" }, { head: "Mobile Phone" }, { head: "Total Invoices (All Time)", align: "center" }, { head: "Frequency Slab", align: "center" }, { head: "Khata Balance", align: "right" }]}
                  rows={customerReports.purchaseFrequencies.map(pf => ({
                    key: pf.customer.id,
                    cells: [
                      <b key="n">{pf.customer.name}</b>, pf.customer.phone, `${pf.invoicesCount} checkouts`,
                      <span key="f" className={`${styles.chip} ${pf.invoicesCount >= 8 ? styles.chipOk : pf.invoicesCount >= 2 ? "" : styles.chipWarn}`}>{pf.frequency}</span>,
                      <b key="k">₹{pf.customer.outstandingCredit.toFixed(2)}</b>,
                    ],
                  }))}
                />
              </Panel>
            </Row>
          </>
        )}

        {/* 5. SUPPLIER ANALYTICS */}
        {activeTab === "suppliers" && (
          <>
            <Row cols="repeat(2, minmax(0, 1fr))">
              <Panel title="Top Suppliers (Procurement Volume)" icon={Truck} size="tall">
                <DataTable
                  empty="No purchase orders for these dates."
                  columns={[{ head: "Supplier" }, { head: "Contact" }, { head: "Orders Count", align: "center" }, { head: "Procurement Cost", align: "right" }]}
                  rows={supplierReports.topSuppliers.map(sup => ({
                    key: sup.id,
                    cells: [<b key="n">{sup.supplierName}</b>, sup.phone, `${sup.count} Orders`, <b key="v">₹{sup.volume.toFixed(2)}</b>],
                  }))}
                />
              </Panel>
              <Panel title="Procurement Cost Flow" icon={BarChart3} size="tall" sub="Monthly purchase order value" extra={<span className={styles.chip}>Last 12 months</span>}>
                <BarsChart
                  label="Purchase order value by month"
                  highlightLast
                  labels={monthlyTrendData.months.map(m => m.split(" ")[0])}
                  series={[{ values: monthlyTrendData.purchaseValues, color: "#5636E8" }]}
                  describe={i => `${monthlyTrendData.months[i]} · ₹${monthlyTrendData.purchaseValues[i].toLocaleString("en-IN")}`}
                />
              </Panel>
            </Row>
            <Row>
              <Panel title="Supplier Fulfillment & Performance Score" icon={ShieldCheck} size="auto" extra={estimate}>
                <DataTable
                  empty="No suppliers yet."
                  columns={[{ head: "Supplier" }, { head: "Fulfillment Rating" }, { head: "Fulfillment Score", align: "center" }, { head: "Purchase Orders Count", align: "center" }, { head: "Dues Outstanding", align: "right" }]}
                  rows={supplierReports.supplierPerformance.map(sp => ({
                    key: sp.supplier.id,
                    cells: [
                      <b key="n">{sp.supplier.name}</b>,
                      <span key="r" className={`${styles.chip} ${sp.score >= 95 ? styles.chipOk : sp.score >= 80 ? "" : styles.chipWarn}`}>{sp.rating}</span>,
                      <b key="s">{sp.score}%</b>, `${sp.totalOrders} POs`,
                      <b key="d" className={styles.down}>₹{sp.supplier.outstandingPayable.toFixed(2)}</b>,
                    ],
                  }))}
                />
              </Panel>
            </Row>
          </>
        )}

        {/* 6. INVENTORY ANALYTICS */}
        {activeTab === "inventory" && (
          <>
            <StatCards
              stats={[
                { label: "Annualized Turnover Rate", value: `${inventoryReports.turnoverRate.toFixed(2)}x`, note: "Standard stock replacement velocity", icon: TrendingUp },
                { label: "Warehouse Allocations", value: `${warehouses.length} Warehouse${warehouses.length === 1 ? "" : "s"}`, note: "Locations set up for this store", icon: Building2 },
                { label: "Dead Capital Valuation", value: fmtINR(deadCapital), note: "Assets with zero period sales velocity", icon: AlertTriangle, tone: styles.down },
              ]}
            />
            <Row>
              <Panel title="Dead Stock Capital Locking Analysis" icon={AlertTriangle} size="auto">
                <DataTable
                  empty="All inventory items are actively selling."
                  columns={[{ head: "Product Name" }, { head: "SKU" }, { head: "Category" }, { head: "Available Stock Units", align: "right" }, { head: "Tied Up Capital Cost", align: "right" }]}
                  rows={productReports.deadStock.map(d => ({
                    key: d.product.id,
                    cells: [
                      <b key="n">{d.product.name}</b>, d.product.sku, d.product.category,
                      `${d.product.stock} ${d.product.unit}s`, <b key="c" className={styles.down}>₹{d.capitalLocked.toFixed(2)}</b>,
                    ],
                  }))}
                />
              </Panel>
            </Row>
            <Row cols="repeat(2, minmax(0, 1fr))">
              <Panel title="Category Valuation Matrix" icon={LayoutGrid} size="tall">
                <DataTable
                  columns={[{ head: "Category" }, { head: "Items Count", align: "center" }, { head: "Cost Valuation", align: "right" }]}
                  rows={inventoryReports.categoryValuationList.map(cat => ({
                    key: cat.name,
                    cells: [<b key="n">{cat.name}</b>, `${cat.count} listings`, <b key="v">₹{cat.costVal.toFixed(2)}</b>],
                  }))}
                />
              </Panel>
              <Panel title="Stock Movement Summaries" icon={ArrowLeftRight} size="tall">
                <div className={styles.list}>
                  <div className={styles.item}><span>Procured Stocks (Inward)</span><b className={styles.up}>+{inventoryReports.movementsSummary.purchaseInQty} units</b></div>
                  <div className={styles.item}><span>Checkout Sales (Outward)</span><b className={styles.down}>-{inventoryReports.movementsSummary.salesOutQty} units</b></div>
                  <div className={styles.item}><span>Store stock adjustments</span><b>{inventoryReports.movementsSummary.adjustmentQty} units</b></div>
                  <div className={styles.item}><span>Customer stock returns</span><b>+{inventoryReports.movementsSummary.returnQty} units</b></div>
                </div>
                <div className={styles.note}>
                  Warehouse stock distribution:{" "}
                  {warehouseUnits <= 0
                    ? "no stock recorded."
                    : warehouses.map(w => `${Math.round(((w.totalQuantity || 0) / warehouseUnits) * 100)}% ${w.name}`).join(" | ")}
                </div>
              </Panel>
            </Row>
          </>
        )}

        {/* 7. FINANCIAL DASHBOARD */}
        {activeTab === "financials" && (
          <>
            <StatCards
              stats={[
                { label: "EBITDA Net Profit", value: signed(financialMetrics.netProfit), note: "Uses an estimate", icon: TrendingUp, tone: financialMetrics.netProfit < 0 ? styles.down : styles.up },
                { label: "GST Tax Liability", value: fmtINR(financialMetrics.taxCollected), icon: FileText },
                { label: "Outstanding Receivables", value: fmtINR(financialMetrics.receivables), icon: Wallet },
                { label: "Outstanding Payables", value: fmtINR(financialMetrics.payables), icon: CreditCard, tone: styles.down },
              ]}
            />
            <Row cols="repeat(2, minmax(0, 1fr))">
              <Panel title="Profit & Loss Statement" icon={FileText} size="auto" sub={`${startDate} to ${endDate}`}>
                {pnlLine("Gross Sales Revenue", fmtINR(financialMetrics.revenue))}
                {pnlLine("(-) Period Discounts", `- ${fmtINR(financialMetrics.discountsGiven)}`, styles.minus)}
                {pnlLine("Net Sales Revenue", signed(financialMetrics.revenue - financialMetrics.discountsGiven), styles.total)}
                {pnlLine("(-) Cost of Goods Sold (COGS)", `- ${fmtINR(financialMetrics.cogs)}`, styles.minus)}
                {pnlLine("Gross profit margin", signed(financialMetrics.grossProfit), styles.total)}
                {pnlLine(<>(-) Operating Overheads (5%) {estimate}</>, `- ${fmtINR(financialMetrics.operatingExpenses - financialMetrics.discountsGiven)}`, styles.minus)}
                {pnlLine("EBITDA Net Profit Position", signed(financialMetrics.netProfit), styles.final)}
              </Panel>
              <Panel title="Cash Flow Summary" icon={Wallet} size="auto" sub="Money actually received and paid">
                <p className={styles.group}>Cash Inflows</p>
                {pnlLine("Cash checkouts (Cash/UPI/Card)", fmtINR(financialMetrics.cashSales))}
                {pnlLine("Customer Khata Collections", fmtINR(financialMetrics.customerCollections))}
                {pnlLine("Total Realized Cash In", fmtINR(financialMetrics.totalCashInflow), `${styles.total} ${styles.up}`)}
                <p className={styles.group}>Cash Outflows</p>
                {pnlLine("Supplier Disbursements (Clearance)", fmtINR(financialMetrics.supplierDisbursements))}
                {pnlLine(<>Operating Overhead {estimate}</>, fmtINR(financialMetrics.revenue * 0.05))}
                {pnlLine("Total Outward Cash Payments", `- ${fmtINR(financialMetrics.totalCashOutflow)}`, `${styles.total} ${styles.down}`)}
                {pnlLine("Net realized Cash position", signed(financialMetrics.netCashFlow), styles.final)}
              </Panel>
            </Row>
          </>
        )}
      </div>

      {/* SCHEDULED REPORT MODAL */}
      {showScheduleModal && (
        <div className={`${styles.overlay} print:hidden`}>
          <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Configure Scheduled Report">
            <div className={styles.modalHead}>
              <h3><Clock size={15} />Configure Scheduled Report</h3>
              <button type="button" onClick={() => setShowScheduleModal(false)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <p className={styles.modalNote}>Saved on this computer. Emails are not sent yet.</p>
            <form onSubmit={handleSaveSchedule}>
              <label>
                Schedule Name *
                <input required type="text" value={schedName} onChange={e => setSchedName(e.target.value)} placeholder="e.g. Weekly Sales Audit" />
              </label>
              <div className={styles.pair}>
                <label>
                  Report Segment
                  <select value={schedType} onChange={e => setSchedType(e.target.value)}>
                    <option>Executive Summary</option>
                    <option>Sales Analytics</option>
                    <option>Product Analytics</option>
                    <option>Customer Analytics</option>
                    <option>Supplier Analytics</option>
                    <option>Inventory Analytics</option>
                    <option>Financial Statement</option>
                  </select>
                </label>
                <label>
                  Frequency
                  <select value={schedFreq} onChange={e => setSchedFreq(e.target.value)}>
                    <option>Daily</option>
                    <option>Weekly</option>
                    <option>Monthly</option>
                  </select>
                </label>
              </div>
              <div className={styles.pair}>
                <label>
                  Format
                  <select value={schedFormat} onChange={e => setSchedFormat(e.target.value)}>
                    <option>PDF</option>
                    <option>Excel</option>
                    <option>CSV</option>
                  </select>
                </label>
                <label>
                  Time of Delivery
                  <input type="time" value={schedTime} onChange={e => setSchedTime(e.target.value)} />
                </label>
              </div>
              <label>
                Recipient Email Address *
                <input required type="email" value={schedEmail} onChange={e => setSchedEmail(e.target.value)} placeholder="manager@billmaster.com" />
              </label>
              <div className={styles.actions}>
                <button type="button" onClick={() => setShowScheduleModal(false)} className={styles.button}>Cancel</button>
                <button type="submit" className={`${styles.button} ${styles.primary}`}>Save Schedule</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </SidebarLayout>
  );
}
