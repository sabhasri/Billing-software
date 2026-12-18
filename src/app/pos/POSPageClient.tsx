"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import ProductCard from "@/components/pos/ProductCard";
import CameraScanner from "@/components/pos/CameraScanner";
import RegisterProductModal from "@/components/pos/RegisterProductModal";
import ScanDock from "@/components/pos/ScanDock";
import LabelScanner from "@/components/pos/LabelScanner";
import PerfPanel from "@/components/PerfPanel";
import MobileScannerPanel from "@/components/pos/MobileScannerPanel";
import { useMobileScanner } from "@/components/pos/useMobileScanner";
import { GstSelect, PriceInput } from "@/components/pos/UnsavedFields";
import { useBarcodeBilling } from "@/components/pos/useBarcodeBilling";
import { useScanner, type ScanSuffix } from "@/components/pos/useScanner";
import barcodeStyles from "@/components/pos/barcode.module.css";
import { codeVariants } from "@/lib/barcode/normalize";
import InvoicePrintPreview from "@/components/pos/InvoicePrintPreview";
import styles from "./pos.module.css";
import { readMobile } from "@/lib/customerMobile";
import { PermissionGuard } from "@/components/PermissionGuard";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useStore } from "@/hooks/useStore";
import { InitialPOSData } from "@/lib/posDataLoader";
import {
  queueOfflineSale,
  listQueuedSales,
  removeQueuedSale,
  syncQueuedSales,
  type QueuedSale,
} from "@/lib/pos/offlineQueue";
import {
  Product,
  SaleItem,
  Invoice,
  Customer,
  HeldBill
} from "@/lib/store";
import {
  Plus,
  Minus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  ShoppingCart,
  Banknote,
  CreditCard,
  Smartphone,
  Split,
  Clock,
  CheckCircle,
  Printer,
  AlertTriangle,
  Pause,
  FolderOpen,
  Keyboard,
  UserPlus,
  X,
  Scan,
  Camera,
  UserCheck,
  Check,
  AlertCircle,
  Loader2,
  Search,
  ShieldAlert,
  RefreshCw,
  Download,
  Package,
  Box,
  Tag,
  Layers,
  ShoppingBag,
  Boxes,
  Component,
  WifiOff,
  CloudOff
} from "lucide-react";

function getCurrencySymbol(customCurrency?: string) {
  const cur = customCurrency || "INR";
  if (cur === "INR" || cur.includes("INR")) return "₹";
  if (cur === "USD" || cur.includes("USD")) return "$";
  if (cur === "EUR" || cur.includes("EUR")) return "€";
  if (cur === "GBP" || cur.includes("GBP")) return "£";
  return cur + " ";
}

function fmtINR(n: number, currencyCode?: string) {
  return getCurrencySymbol(currencyCode) + " " + Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const PAYMENT_OPTIONS = [
  { key: "Cash", Icon: Banknote },
  { key: "Card", Icon: CreditCard },
  { key: "UPI", Icon: Smartphone },
  { key: "Split", Icon: Split },
  { key: "Credit", Icon: Clock },
] as const;

// Deterministic category → color-swatch mapping for the POS product rail (brand palette).
const CATEGORY_SWATCH_COLORS = [
  { bg: "bg-blue-100", text: "text-blue-700" },
  { bg: "bg-emerald-100", text: "text-emerald-700" },
  { bg: "bg-amber-100", text: "text-amber-700" },
  { bg: "bg-rose-100", text: "text-rose-700" },
  { bg: "bg-sky-100", text: "text-sky-700" },
];

// Generic product-icon set for the fallback badge — deterministic per category, no
// semantic mapping needed since category names are free text.
const CATEGORY_ICONS = [Package, Box, Tag, Layers, ShoppingBag, Boxes, Component];

function hashString(str: string) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

function getCategorySwatch(category?: string) {
  if (!category) return CATEGORY_SWATCH_COLORS[0];
  return CATEGORY_SWATCH_COLORS[hashString(category) % CATEGORY_SWATCH_COLORS.length];
}

function getCategoryIcon(category?: string) {
  if (!category) return CATEGORY_ICONS[0];
  return CATEGORY_ICONS[hashString(category) % CATEGORY_ICONS.length];
}

export default function POSPageClient({ initialData }: { initialData: InitialPOSData }) {
  return (
    <PermissionGuard permission="billing.view">
      <POSPageContent initialData={initialData} />
    </PermissionGuard>
  );
}

function POSPageContent({ initialData }: { initialData: InitialPOSData }) {
  const { store: storeData } = useStore();
  const { user: currentUser, can } = useCurrentUser();

  // ── Instant Synchronous State Initialization ──────────────────────────────
  const [products, setProducts] = useState<Product[]>(() => initialData.products);
  const [customers, setCustomers] = useState<Customer[]>(() => initialData.customers);

  // Settings State
  const [storeName, setStoreName] = useState(() => initialData.store.name);
  const [gstNumber, setGstNumber] = useState(() => initialData.store.gstNumber);
  const [gstEnabled, setGstEnabled] = useState(() => initialData.settings.gstEnabled);

  // Keyboard Shortcuts & Modal Toggles
  const [showShortcutHelp, setShowShortcutHelp] = useState(false);
  const [showCreditWarningModal, setShowCreditWarningModal] = useState(false);
  const [creditWarningData, setCreditWarningData] = useState<{
    customerName: string;
    creditLimit: number;
    outstanding: number;
    invoiceAmount: number;
    newOutstanding: number;
    exceededBy: number;
  } | null>(null);

  const [showAdminAuthModal, setShowAdminAuthModal] = useState(false);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [overrideReason, setOverrideReason] = useState("");

  // The two steps of one bill. The cart and every field below are shared by both.
  const [stage, setStage] = useState<"products" | "checkout">("products");
  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [customerQuery, setCustomerQuery] = useState("");
  const [posCustomerId, setPosCustomerId] = useState<Customer["id"] | null>(null);
  // Whether the button used to complete this sale also asks for the receipt to be printed.
  const printAfterSaleRef = useRef(false);

  // POS Search & Cart State
  const [posCustomerName, setPosCustomerName] = useState("");
  const [posCustomerPhone, setPosCustomerPhone] = useState("");
  const [posCustomerEmail, setPosCustomerEmail] = useState("");
  const [posCart, setPosCart] = useState<SaleItem[]>([]);
  const [posSearchQuery, setPosSearchQuery] = useState("");
  const [barcodeScannerInput, setBarcodeScannerInput] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [categoriesList, setCategoriesList] = useState<string[]>(() => initialData.categories);
  const [posPaymentMode, setPosPaymentMode] = useState<"Cash" | "UPI" | "Card" | "Credit">("Cash");
  // Split payment: paying one bill across more than one mode (e.g. part Cash, part UPI).
  // Off by default — the single posPaymentMode dropdown above still drives a normal sale.
  // When on, splitPaymentLines is the source of truth instead, and must sum to exactly the
  // bill total before checkout is allowed (a partial amount left on the customer's account is
  // not supported in split mode — use the existing single "Credit" mode for that).
  const [useSplitPayment, setUseSplitPayment] = useState<boolean>(false);
  const [splitPaymentLines, setSplitPaymentLines] = useState<
    { mode: "Cash" | "UPI" | "Card" | "Bank"; amount: string; referenceNo: string }[]
  >([{ mode: "Cash", amount: "", referenceNo: "" }]);
  const [globalDiscount, setGlobalDiscount] = useState<number>(0);
  const [isSubmittingSale, setIsSubmittingSale] = useState<boolean>(false);
  const submittingRef = useRef(false);
  const setSubmitting = (value: boolean) => {
    submittingRef.current = value;
    setIsSubmittingSale(value);
  };

  // Offline billing: lets a sale be completed (and a receipt printed) with no server
  // connection, queued in the browser's own storage, and submitted automatically once the
  // connection returns. See src/lib/pos/offlineQueue.ts for exactly what this does and does
  // not cover (no service worker / full offline page-reload support, no guarantee against an
  // oversold item — both deliberately disclosed limitations, not oversights).
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<QueuedSale[]>([]);
  const [showOfflinePanel, setShowOfflinePanel] = useState<boolean>(false);
  const [isSyncingOffline, setIsSyncingOffline] = useState<boolean>(false);

  // ── Warehouse Selector ───────────────────────────────────────────────────
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("bm_selected_warehouse");
      if (saved && initialData.warehouses.some((w) => w.name === saved)) {
        return saved;
      }
    }
    return initialData.defaultWarehouseName;
  });

  const [autoSelectedSource, setAutoSelectedSource] = useState<string | null>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("bm_selected_warehouse");
      if (saved && initialData.warehouses.some((w) => w.name === saved)) {
        return "Restored";
      }
    }
    return initialData.autoSelectedSource || "Auto Selected";
  });

  const [warehousesList, setWarehousesList] = useState(() => initialData.warehouses);
  const [warehouseStock, setWarehouseStock] = useState<Record<string | number, Record<string, number>>>(() => initialData.warehouseStock);

  /** Returns stock for a product in the currently selected warehouse */
  const getWarehouseStock = (productId: string | number): number => {
    if (!selectedWarehouse) return 0;
    return warehouseStock[productId]?.[selectedWarehouse] ?? 0;
  };

  /** True when a product has zero stock in the chosen warehouse */
  const isUnavailableInWarehouse = (product: Product): boolean => {
    if (!selectedWarehouse) return false;
    return getWarehouseStock(product.id) <= 0;
  };

  // Barcode scanning
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showPhonePanel, setShowPhonePanel] = useState(false);
  const [saveItemId, setSaveItemId] = useState<string | null>(null);
  const [labelItemId, setLabelItemId] = useState<string | null>(null);
  const [scanSuffix, setScanSuffix] = useState<ScanSuffix>("Enter");
  useEffect(() => {
    if (localStorage.getItem("bm_scanner_suffix") === "Tab") setScanSuffix("Tab");
  }, []);
  const barcode = useBarcodeBilling({
    products,
    setProducts,
    cart: posCart,
    setCart: setPosCart,
    stock: warehouseStock,
    setStock: setWarehouseStock,
    warehouse: selectedWarehouse,
  });

  const [heldBills, setHeldBills] = useState<HeldBill[]>([]);
  const [receiptInvoice, setReceiptInvoice] = useState<Invoice | null>(null);
  // The saved sale shown in the Invoice Print Preview after "Complete & Print Bill".
  const [printSale, setPrintSale] = useState<{
    id: string;
    invoiceNo: string;
    payments?: { mode: string; amount: number }[];
  } | null>(null);

  // Add Customer Modal
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false);
  const [newCustName, setNewCustName] = useState("");
  const [newCustPhone, setNewCustPhone] = useState("");
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);

  // Customer recognition: once 10 digits are typed, ask the server who has this number.
  const mobile = readMobile(posCustomerPhone);
  const [mobileCheck, setMobileCheck] = useState<{
    digits: string;
    state: "checking" | "found" | "new" | "inactive" | "several" | "failed";
    canCreate?: boolean;
  } | null>(null);
  const [mobileRetry, setMobileRetry] = useState(0);

  useEffect(() => {
    if (mobile.status !== "valid") {
      setMobileCheck(null);
      return;
    }
    const digits = mobile.digits;
    // Changing the number cancels the earlier search, so a late reply cannot fill the wrong name.
    const controller = new AbortController();
    setMobileCheck({ digits, state: "checking" });
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/customers/lookup?phone=${digits}`, { signal: controller.signal });
        if (!res.ok) throw new Error("lookup failed");
        const json = await res.json();
        const active = json.matches.filter((c: Customer) => c.status === "Active");
        if (active.length) {
          // Keep the on-screen list current, including credit limit and amount due.
          setCustomers(prev => [
            ...prev.map(p => ({ ...p, ...active.find((c: Customer) => c.id === p.id) })),
            ...active
              .filter((c: Customer) => !prev.some(p => p.id === c.id))
              .map((c: Customer) => ({ ...c, totalPurchases: 0, totalPaid: 0, lastPurchaseDate: "" })),
          ]);
        }
        setMobileCheck({
          digits,
          state: active.length === 1 ? "found" : active.length > 1 ? "several" : json.matches.length ? "inactive" : "new",
          canCreate: json.canCreate,
        });
      } catch {
        if (!controller.signal.aborted) setMobileCheck({ digits, state: "failed" });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mobile.status, mobile.digits, mobileRetry]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const barcodeInputRef = useRef<HTMLInputElement>(null);

  // BUG-006 fix (see docs/audit/BUG_AND_ERROR_REPORT.md): a per-checkout-attempt idempotency
  // key, generated once and reused only while retrying the SAME submission (e.g. the credit
  // override flow re-calling handleProcessSale for the same cart, or a client-side retry after a
  // network error). It's cleared once the cart is cleared after a successful sale, so the next
  // distinct sale gets a fresh key. This replaces relying solely on the old storeId+userId+
  // paymentMode+total+items.length heuristic, which could misidentify two different sales with
  // the same total and item count as duplicates.
  const idempotencyKeyRef = useRef<string | null>(null);
  const getIdempotencyKey = () => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }
    return idempotencyKeyRef.current;
  };

  // Re-reads the offline queue from IndexedDB into component state. Called on mount (so a
  // queue left over from a previous, still-unsynced session is visible immediately), after a
  // sync attempt, and after a manual discard.
  const refreshOfflineQueue = async () => {
    try {
      const list = await listQueuedSales();
      setOfflineQueue(list);
    } catch {
      // IndexedDB unavailable (private browsing in some browsers, or a very old browser) —
      // offline billing just isn't available this session; the POS still works normally
      // while actually online, which is the only thing that matters in that case.
    }
  };

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setIsOnline(navigator.onLine);
    }
    refreshOfflineQueue();

    const handleOnline = async () => {
      setIsOnline(true);
      setIsSyncingOffline(true);
      try {
        await syncQueuedSales();
      } finally {
        setIsSyncingOffline(false);
        await refreshOfflineQueue();
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  const handleManualSync = async () => {
    setIsSyncingOffline(true);
    try {
      await syncQueuedSales();
    } finally {
      setIsSyncingOffline(false);
      await refreshOfflineQueue();
    }
  };

  const handleDiscardQueuedSale = async (id: string) => {
    if (!confirm("Discard this queued offline sale? It will NOT be submitted and this cannot be undone.")) return;
    await removeQueuedSale(id);
    await refreshOfflineQueue();
  };

  // Session stats
  const activeUser = currentUser || initialData.currentUser;
  const cashierName = activeUser?.name || "Unknown User";
  const userRoleName = activeUser?.role?.name || "";
  const canChangeWarehouse = userRoleName === "Admin" || userRoleName === "Manager" || (can && can("inventory.edit"));

  const currentDateFormatted = useMemo(() => {
    return new Date().toLocaleDateString("en-IN", {
      year: "numeric",
      month: "long",
      day: "numeric"
    });
  }, []);

  useEffect(() => {
    if (storeData) {
      setStoreName(storeData.name);
      setGstNumber(storeData.gstNumber);
    }
  }, [storeData]);

  // Background Re-validation (runs quietly without wiping visible state)
  const refreshPOSData = async () => {
    try {
      const [settingsRes, prodRes, catRes, custRes, whRes, invRes] = await Promise.all([
        fetch("/api/settings").catch(() => null),
        fetch("/api/products").catch(() => null),
        fetch("/api/categories?status=Active").catch(() => null),
        fetch("/api/customers?status=Active").catch(() => null),
        fetch("/api/warehouses").catch(() => null),
        fetch("/api/inventory").catch(() => null),
      ]);

      if (settingsRes && settingsRes.ok) {
        const data = await settingsRes.json();
        setStoreName(data.name || "BillMaster Enterprise POS");
        setGstNumber(data.gstNumber || "");
        const s = data.settings || {};
        if (s.gstEnabled !== undefined) setGstEnabled(s.gstEnabled === "true");
      }

      if (prodRes && prodRes.ok) {
        const prodData = await prodRes.json();
        setProducts(prodData);
      }

      if (catRes && catRes.ok) {
        const catData = await catRes.json();
        setCategoriesList(catData.map((c: any) => c.name));
      }

      if (custRes && custRes.ok) {
        const custData = await custRes.json();
        setCustomers(custData);
      }

      if (whRes && whRes.ok) {
        const whData = await whRes.json();
        const activeWarehouses = whData
          .filter((w: any) => w.status === "Active")
          .map((w: any) => ({
            id: w.id,
            name: w.name,
            isDefault: !!w.isDefault,
            status: w.status,
          }));
        setWarehousesList(activeWarehouses);
      }

      if (invRes && invRes.ok) {
        const invData = await invRes.json();
        const stockMap: Record<string | number, Record<string, number>> = {};
        invData.forEach((item: any) => {
          stockMap[item.id] = {};
          item.warehouses.forEach((wh: any) => {
            stockMap[item.id][wh.warehouseName] = wh.stock;
          });
        });
        setWarehouseStock(stockMap);
      }
    } catch (err) {
      console.error("Background POS revalidation failed:", err);
    }
  };

  // Listen for global storage changes
  useEffect(() => {
    const handleStorageChange = () => {
      refreshPOSData();
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // Keyboard Shortcuts Handler. The ref always holds the latest version, so keys never act on old values.
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (["F2", "F3", "F4", "F8", "F9"].includes(e.key)) e.preventDefault();
    if (printSale) return;

    // Escape: Close Active Popups
    if (e.key === "Escape") {
      setReceiptInvoice(null);
      setShowAddCustomerModal(false);
      setShowShortcutHelp(false);
      setShowCartDrawer(false);
      setSaveItemId(null);
      setCameraOpen(false);
      setShowPhonePanel(false);
      return;
    }

    // Receipt popup shortcuts (P = Print, D = Download)
    if (receiptInvoice) {
      // Leave browser shortcuts such as Ctrl+P alone.
      if (e.ctrlKey || e.metaKey || e.altKey || typeof e.key !== "string") return;
      const key = e.key.toLowerCase();
      if (key === "p") {
        e.preventDefault();
        printReceipt();
      } else if (key === "d") {
        e.preventDefault();
        if (receiptInvoice.offlinePending) {
          alert("This sale hasn't synced to the server yet (no connection) — a downloadable copy will be available once it syncs.");
        } else {
          window.open(`/receipts/${receiptInvoice.id}`, "_blank");
        }
      }
      return;
    }

    if (showAddCustomerModal || showShortcutHelp || showCreditWarningModal || showAdminAuthModal) return;
    if (saveItemId || labelItemId || cameraOpen || showPhonePanel) return;

    // F2 / F3: search or scan, going back to product selection if needed
    if (e.key === "F2" || e.key === "F3") {
      setStage("products");
      setShowCartDrawer(false);
      const ref = e.key === "F2" ? searchInputRef : barcodeInputRef;
      setTimeout(() => {
        ref.current?.focus();
        ref.current?.select();
      }, 0);
    }
    // F4: Save Current Cart As Hold Bill
    if (e.key === "F4") handleHoldBill();
    // F8: go to checkout, then complete and print
    if (e.key === "F8" && !e.repeat) {
      if (stage === "products") goToCheckout();
      else document.getElementById("pos-save-sale-btn")?.click();
    }
    // F9: Cancel the sale after confirmation
    if (e.key === "F9") handleClearCart();
  };

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  // Scan box: a code is complete only at Enter (or Tab), so a short code cannot match too early.
  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" && !(e.key === "Tab" && scanSuffix === "Tab")) return;
    const code = e.currentTarget.value.trim();
    if (!code) return;
    e.preventDefault();
    setBarcodeScannerInput("");
    barcode.scan(code);
  };

  const handleAddProductToCart = (product: Product, quantityToAdd: number) => {
    if (!selectedWarehouse) {
      alert("Please select a Warehouse before adding items to cart.");
      return;
    }
    const whStock = getWarehouseStock(product.id);
    setPosCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        const newQty = existing.quantity + quantityToAdd;
        if (newQty > whStock) {
          alert(`Insufficient stock in ${selectedWarehouse}! Available: ${whStock} ${product.unit}`);
          return prev;
        }
        return prev.map(item =>
          item.product.id === product.id ? { ...item, quantity: newQty } : item
        );
      }
      if (quantityToAdd > whStock) {
        alert(`Insufficient stock in ${selectedWarehouse}! Available: ${whStock} ${product.unit}`);
        return prev;
      }
      return [...prev, { product, quantity: quantityToAdd, discountPercent: 0 }];
    });
  };

  const handleUpdateCartQty = (productId: number | string, qty: number) => {
    const line = posCart.find(item => item.product.id === productId);
    if (!line) return;
    const product = products.find(p => p.id === productId) || line.product;

    if (qty <= 0) {
      handleRemoveFromCart(productId);
      return;
    }

    if (line.product.unsaved) {
      setPosCart(prev =>
        prev.map(item => (item.product.id === productId ? { ...item, quantity: qty } : item))
      );
      return;
    }

    const whStock = selectedWarehouse ? getWarehouseStock(productId) : product.stock;
    if (qty > whStock) {
      alert(`Insufficient stock in ${selectedWarehouse || "store"}! Available: ${whStock} ${product.unit}`);
      return;
    }

    setPosCart(prev =>
      prev.map(item => (item.product.id === productId ? { ...item, quantity: qty } : item))
    );
  };

  const handleRemoveFromCart = (productId: number | string) => {
    setPosCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const resetBillScreen = () => {
    setPosCustomerId(null);
    setCustomerQuery("");
    setShowCartDrawer(false);
    setStage("products");
  };

  const handleClearCart = () => {
    if (posCart.length === 0) return;
    if (confirm("Cancel this sale and empty the cart?")) {
      resetBillScreen();
      setPosCart([]);
      setPosCustomerName("");
      setPosCustomerPhone("");
      setPosCustomerEmail("");
      setGlobalDiscount(0);
      idempotencyKeyRef.current = null;
      setUseSplitPayment(false);
      setSplitPaymentLines([{ mode: "Cash", amount: "", referenceNo: "" }]);
    }
  };

  const handleHoldBill = () => {
    if (posCart.length === 0) {
      alert("Cart is empty! Nothing to hold.");
      return;
    }
    const customerName = linkedCustomer?.name || posCustomerName.trim() || "Walk-in Customer";
    const newHeld: HeldBill = {
      id: String(Date.now()),
      date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      customerName,
      customerPhone: posCustomerPhone.trim() || "N/A",
      cart: posCart,
      paymentMode: posPaymentMode,
      globalDiscount
    };
    setHeldBills(prev => [...prev, newHeld]);
    resetBillScreen();
    setPosCart([]);
    idempotencyKeyRef.current = null;
    setPosCustomerName("");
    setPosCustomerPhone("");
    setGlobalDiscount(0);
    setUseSplitPayment(false);
    setSplitPaymentLines([{ mode: "Cash", amount: "", referenceNo: "" }]);
    alert("Bill put on Hold successfully.");
  };

  const handleRestoreHeldBill = (held: HeldBill) => {
    if (posCart.length > 0 && !confirm("The current cart will be replaced by this held bill. Continue?")) return;
    setPosCustomerId(null);
    setUseSplitPayment(false);
    setSplitPaymentLines([{ mode: "Cash", amount: "", referenceNo: "" }]);
    idempotencyKeyRef.current = null;
    setPosCart(held.cart);
    // "Walk-in Customer" and "N/A" are placeholders, not real details.
    setPosCustomerName(held.customerName === "Walk-in Customer" ? "" : held.customerName);
    setPosCustomerPhone(held.customerPhone === "N/A" ? "" : held.customerPhone);
    setPosPaymentMode(held.paymentMode);
    setGlobalDiscount(held.globalDiscount);
    setHeldBills(prev => prev.filter(b => b.id !== held.id));
  };

  // Filter products by category and search query
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchCat = selectedCategory === "All" || p.category === selectedCategory;
      const q = posSearchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        ((p as any).manufacturerBarcode && (p as any).manufacturerBarcode.toLowerCase().includes(q)) ||
        ((p as any).internalBarcode && (p as any).internalBarcode.toLowerCase().includes(q)) ||
        !!p.barcodes?.some(b => b.code.toLowerCase().includes(q)) ||
        codeVariants(q).some(code => code === p.barcode);
      return matchCat && matchSearch && p.status === "Active";
    });
  }, [products, selectedCategory, posSearchQuery]);

  // Calculations
  const billSummary = useMemo(() => {
    let subtotal = 0;
    let cgst = 0;
    let sgst = 0;

    posCart.forEach(item => {
      const itemSubtotal = item.quantity * item.product.sellingPrice;
      const discountVal = itemSubtotal * (item.discountPercent / 100);
      const taxable = itemSubtotal - discountVal;

      subtotal += itemSubtotal;

      if (gstEnabled) {
        const gstVal = taxable * (item.product.gstRate / 100);
        cgst += gstVal / 2;
        sgst += gstVal / 2;
      }
    });

    const discountVal = subtotal * (globalDiscount / 100);
    const totalGst = cgst + sgst;
    const preciseTotal = subtotal - discountVal + totalGst;
    const finalTotal = Math.max(0, Math.round(preciseTotal));
    const roundOff = Number((finalTotal - preciseTotal).toFixed(2));

    return {
      subtotal,
      discountVal,
      cgst,
      sgst,
      totalGst,
      roundOff,
      finalTotal
    };
  }, [posCart, globalDiscount, gstEnabled]);

  // Split payment: how much of the bill has actually been allocated across the entered
  // lines so far, and what's left. Lines with a blank/zero/invalid amount don't count yet —
  // the cashier is still filling them in.
  const splitPaymentEntered = useMemo(() => {
    return splitPaymentLines.reduce((sum, line) => {
      const amt = parseFloat(line.amount);
      return sum + (isFinite(amt) && amt > 0 ? amt : 0);
    }, 0);
  }, [splitPaymentLines]);

  const splitPaymentRemaining = Number((billSummary.finalTotal - splitPaymentEntered).toFixed(2));
  const splitPaymentValid = useSplitPayment
    ? splitPaymentLines.filter(l => parseFloat(l.amount) > 0).length > 1 && Math.abs(splitPaymentRemaining) < 0.01
    : true;

  const money = (n: number) => getCurrencySymbol() + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  const isCartEmpty = posCart.length === 0;
  const totalQuantity = posCart.reduce((sum, item) => sum + item.quantity, 0);
  const canComplete = !isCartEmpty && !isSubmittingSale && !(useSplitPayment && !splitPaymentValid);

  // The saved customer this bill belongs to: the one picked from the list, else a matching mobile
  // number. Customers without a phone are loaded with "", so an empty number must match nobody.
  // "+91 98765 43210" and "9876543210" are the same number.
  const phoneMatches = posCustomerPhone.trim()
    ? customers.filter(
        c =>
          c.phone === posCustomerPhone.trim() ||
          (mobile.status === "valid" && readMobile(c.phone).digits === mobile.digits)
      )
    : [];
  const activeMatches = phoneMatches.filter(c => c.status !== "Inactive");
  const linkedCustomer =
    posCustomerId !== null
      ? customers.find(c => c.id === posCustomerId)
      : activeMatches.length === 1
      ? activeMatches[0]
      : phoneMatches.length === 1
      ? phoneMatches[0]
      : undefined;

  // What the line under the customer fields says while no saved customer is linked.
  const mobileState =
    mobile.status !== "valid"
      ? mobile.status
      : mobileCheck?.digits === mobile.digits
      ? mobileCheck.state
      : "checking";
  const isCreditSale = !useSplitPayment && posPaymentMode === "Credit";

  const customerSearch = customerQuery.trim().toLowerCase();
  const customerMatches = customerSearch
    ? customers.filter(c => `${c.name} ${c.phone}`.toLowerCase().includes(customerSearch)).slice(0, 8)
    : [];

  const selectCustomer = (customer: Customer) => {
    setPosCustomerId(customer.id);
    setPosCustomerName(customer.name);
    setPosCustomerPhone(customer.phone);
    setCustomerQuery("");
  };

  const clearCustomer = () => {
    setPosCustomerId(null);
    setPosCustomerName("");
    setPosCustomerPhone("");
    setPosCustomerEmail("");
    setCustomerQuery("");
  };

  const goToCheckout = () => {
    if (posCart.length === 0) return;
    setShowCartDrawer(false);
    setStage("checkout");
  };

  const choosePayment = (key: (typeof PAYMENT_OPTIONS)[number]["key"]) => {
    if (key === "Split") {
      if (useSplitPayment) return;
      setUseSplitPayment(true);
      setSplitPaymentLines([
        { mode: "Cash", amount: "", referenceNo: "" },
        { mode: "UPI", amount: "", referenceNo: "" },
      ]);
      return;
    }
    setUseSplitPayment(false);
    setSplitPaymentLines([{ mode: "Cash", amount: "", referenceNo: "" }]);
    setPosPaymentMode(key);
  };

  const changeWarehouse = (newWh: string) => {
    setSelectedWarehouse(newWh);
    setAutoSelectedSource(null);
    if (newWh) {
      localStorage.setItem("bm_selected_warehouse", newWh);
    } else {
      localStorage.removeItem("bm_selected_warehouse");
    }
    if (posCart.length > 0 && newWh) {
      // Re-validate cart against new warehouse
      const invalid = posCart.filter(item => !item.product.unsaved && (warehouseStock[item.product.id]?.[newWh] ?? 0) < item.quantity);
      if (invalid.length > 0) {
        alert(`Warning: ${invalid.length} item(s) in cart exceed available stock in "${newWh}". Please review your cart.`);
      }
    }
  };

  const completeSale = (print: boolean) => {
    printAfterSaleRef.current = print;
    handleProcessSale(false);
  };

  const printReceipt = () => {
    if (!receiptInvoice) return;
    // An unsynced offline sale has no receipt page yet, so print what is on screen.
    if (receiptInvoice.offlinePending) window.print();
    else window.open(`/receipts/${receiptInvoice.id}?print=1`, "_blank");
  };

  const warehouseOptions =
    warehousesList.length === 0 ? (
      <option value="">No warehouse configured</option>
    ) : (
      warehousesList.map(wh => (
        <option key={wh.id} value={wh.name}>
          {wh.name}{wh.isDefault ? " (Store Default)" : ""}
        </option>
      ))
    );

  const quantityControl = (item: SaleItem) => (
    <span className={styles.qty}>
      <button type="button" aria-label={`Fewer ${item.product.name}`} onClick={() => handleUpdateCartQty(item.product.id, item.quantity - 1)}>
        <Minus size={11} />
      </button>
      <input
        type="number"
        min="1"
        value={item.quantity}
        aria-label={`Quantity of ${item.product.name}`}
        onFocus={e => e.currentTarget.select()}
        onChange={e => handleUpdateCartQty(item.product.id, parseInt(e.target.value) || 1)}
      />
      <button type="button" aria-label={`More ${item.product.name}`} onClick={() => handleUpdateCartQty(item.product.id, item.quantity + 1)}>
        <Plus size={11} />
      </button>
    </span>
  );

  const handleAddCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingCustomer) return;
    const name = newCustName.trim();
    const typed = readMobile(newCustPhone);
    const phone = typed.status === "valid" ? typed.digits : newCustPhone.trim();
    if (!name || !phone) return;

    const same = typed.status === "valid" ? customers.find(c => readMobile(c.phone).digits === typed.digits) : undefined;
    if (same) {
      alert(`This number is already saved as ${same.name}. They are now selected on this bill.`);
      selectCustomer(same);
      setShowAddCustomerModal(false);
      setNewCustName("");
      setNewCustPhone("");
      return;
    }

    setIsSavingCustomer(true);
    try {
      // The sale sends this customer's id to the server, so it has to be a real saved record.
      const res = await fetch("/api/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, phone }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create customer");

      const createdCust: Customer = {
        id: json.id,
        name: json.name,
        phone: json.phone,
        address: json.address,
        gstNumber: json.gstNumber,
        customerType: json.customerType,
        creditLimit: json.creditLimit,
        outstandingCredit: json.outstandingCredit,
        totalPurchases: 0,
        totalPaid: 0,
        lastPurchaseDate: "",
        status: json.status,
        joinedDate: json.joinedDate,
      };

      setCustomers(prev => [...prev, createdCust]);
      setPosCustomerId(createdCust.id);
      setPosCustomerName(createdCust.name);
      setPosCustomerPhone(createdCust.phone);
      setShowAddCustomerModal(false);
      setNewCustName("");
      setNewCustPhone("");
    } catch (err: any) {
      // Keep the form open with what was typed so the cashier can correct it or retry.
      alert("Customer was not saved: " + (err.message || "unknown error"));
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const handleAdminOverrideSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminUsername || !adminPassword || !overrideReason) {
      alert("Please fill in all fields.");
      return;
    }
    if (!linkedCustomer) return;

    try {
      const res = await fetch("/api/sales/credit-override", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: adminUsername,
          password: adminPassword,
          reason: overrideReason,
          customerId: String(linkedCustomer.id),
          amount: billSummary.finalTotal,
        })
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.error || "The override was not approved.");
        return;
      }
      setShowAdminAuthModal(false);
      setShowCreditWarningModal(false);
      setAdminUsername("");
      setAdminPassword("");
      setOverrideReason("");
      handleProcessSale(true);
    } catch (err) {
      alert("Failed to authenticate Admin.");
    }
  };

  const handleProcessSale = async (bypassOverride = false) => {
    if (submittingRef.current) return;

    if (!selectedWarehouse) {
      alert("Please select a Dispatch Warehouse before processing sale.");
      return;
    }

    if (posCart.length === 0) {
      alert("Cart is empty! Add products before checking out.");
      return;
    }

    const unpriced = posCart.filter(item => item.product.unsaved && !(item.product.sellingPrice > 0));
    if (unpriced.length > 0) {
      alert(`Type a price for: ${unpriced.map(item => item.product.name || item.product.sku).join(", ")}`);
      return;
    }

    const overMrp = posCart.filter(item => item.product.unsaved && (item.product.mrp ?? 0) > 0 && item.product.sellingPrice > (item.product.mrp ?? 0));
    if (overMrp.length > 0) {
      alert(`The selling price is above the MRP for: ${overMrp.map(item => item.product.name || item.product.sku).join(", ")}. Lower it to the MRP or less.`);
      return;
    }

    if (useSplitPayment && !splitPaymentValid) {
      alert(
        splitPaymentRemaining > 0
          ? `Split payment is short by ${getCurrencySymbol()} ${splitPaymentRemaining.toFixed(2)}. Add another payment line or adjust an amount — split payment must cover the full bill.`
          : `Split payment lines add up to ${getCurrencySymbol()} ${Math.abs(splitPaymentRemaining).toFixed(2)} more than the bill. Adjust an amount so it matches exactly.`
      );
      return;
    }

    if (!useSplitPayment && posPaymentMode === "Credit" && !linkedCustomer) {
      alert("A credit sale needs a saved customer. Choose one from the list or add a new customer.");
      return;
    }

    setSubmitting(true);

    const customerName = linkedCustomer?.name || posCustomerName.trim() || "Walk-in Customer";
    const customerPhone = posCustomerPhone.trim();
    const invoiceTotal = billSummary.finalTotal;
    const checkCust = linkedCustomer;

    if (!useSplitPayment && posPaymentMode === "Credit") {
      if (checkCust) {
        const currentOutstanding = checkCust.outstandingCredit || 0;
        const limit = checkCust.creditLimit || 0;
        const newOutstanding = currentOutstanding + invoiceTotal;
        if (newOutstanding > limit && !bypassOverride) {
          setCreditWarningData({
            customerName: checkCust.name,
            creditLimit: limit,
            outstanding: currentOutstanding,
            invoiceAmount: invoiceTotal,
            newOutstanding,
            exceededBy: newOutstanding - limit
          });
          setShowCreditWarningModal(true);
          setSubmitting(false);
          return;
        }
      }
    }

    const salePayload = {
      // Stock is taken from the warehouse chosen on screen
      warehouseId: warehousesList.find(w => w.name === selectedWarehouse)?.id,
      customerId: checkCust ? checkCust.id : null,
      customerNameFallback: checkCust ? null : customerName,
      customerPhoneFallback: checkCust ? null : customerPhone,
      customerEmailFallback: checkCust ? null : posCustomerEmail.trim() || null,
      paymentMode: useSplitPayment ? "Split" : posPaymentMode,
      payments: useSplitPayment
        ? splitPaymentLines
            .filter(l => parseFloat(l.amount) > 0)
            .map(l => ({ mode: l.mode, amount: parseFloat(parseFloat(l.amount).toFixed(2)), referenceNo: l.referenceNo.trim() || undefined }))
        : undefined,
      idempotencyKey: getIdempotencyKey(),
      subtotal: parseFloat(billSummary.subtotal.toFixed(2)),
      discountAmount: parseFloat(billSummary.discountVal.toFixed(2)),
      cgst: parseFloat(billSummary.cgst.toFixed(2)),
      sgst: parseFloat(billSummary.sgst.toFixed(2)),
      roundOff: billSummary.roundOff,
      total: invoiceTotal,
      items: posCart.map(item => {
        const itemSubtotal = item.quantity * item.product.sellingPrice;
        const discountVal = itemSubtotal * (item.discountPercent / 100);
        const taxable = itemSubtotal - discountVal;
        const gstVal = taxable * (item.product.gstRate / 100);
        return {
          productId: item.product.id,
          quantity: item.quantity,
          sellingPrice: item.product.sellingPrice,
          discountPercent: item.discountPercent,
          cgst: parseFloat((gstVal / 2).toFixed(2)),
          sgst: parseFloat((gstVal / 2).toFixed(2)),
          total: parseFloat((taxable + gstVal).toFixed(2)),
          unsaved: item.product.unsaved
            ? {
                name: item.product.name.trim() || `Item ${item.product.sku}`.slice(0, 120),
                barcode: item.product.sku,
                gstRate: item.product.gstRate,
              }
            : undefined,
        };
      }),
    };

    // Shared by both the "already known offline" path and the "thought we were online but the
    // request never reached the server" path below — queues the sale locally instead of losing
    // it, and gives the cashier a receipt to hand over immediately so billing doesn't stop.
    const queueSaleOffline = async () => {
      const offlineKey = getIdempotencyKey();
      const refNo = `OFFLINE-${offlineKey.slice(0, 8).toUpperCase()}`;

      await queueOfflineSale({
        id: offlineKey,
        createdAt: Date.now(),
        payload: salePayload,
        summary: { total: invoiceTotal, itemCount: posCart.length, customerName },
        status: "pending",
      });

      const custPref = (checkCust as any)?.preferredInvoiceDelivery;
      const offlineInvoice: Invoice = {
        id: refNo,
        invoiceNo: refNo,
        date: new Date().toLocaleString("en-IN", {
          day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true
        }),
        customerName,
        customerPhone,
        customerEmail: (checkCust as any)?.email || posCustomerEmail.trim() || "",
        preferredInvoiceDelivery: custPref || "ASK_EVERY_TIME",
        items: posCart,
        subtotal: salePayload.subtotal,
        discountAmount: salePayload.discountAmount,
        cgst: salePayload.cgst,
        sgst: salePayload.sgst,
        roundOff: salePayload.roundOff,
        total: salePayload.total,
        paymentMode: salePayload.paymentMode as Invoice["paymentMode"],
        payments: salePayload.payments,
        offlinePending: true,
      };

      setReceiptInvoice(offlineInvoice);
      resetBillScreen();
      setPosCart([]);
      idempotencyKeyRef.current = null;
      setPosCustomerName("");
      setPosCustomerPhone("");
      setPosCustomerEmail("");
      setGlobalDiscount(0);
      setCreditWarningData(null);
      setUseSplitPayment(false);
      setSplitPaymentLines([{ mode: "Cash", amount: "", referenceNo: "" }]);
      await refreshOfflineQueue();
    };

    if (!isOnline) {
      try {
        await queueSaleOffline();
      } catch (queueErr: any) {
        console.error("Offline queue error:", queueErr);
        alert(
          "Could not save this sale for offline billing: " +
            (queueErr.message || "unknown error") +
            ". The cart has NOT been cleared — please try again."
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    try {
      let res: Response;
      try {
        res = await fetch("/api/sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(salePayload),
        });
      } catch (networkErr) {
        // The browser believed it was online but the request never reached the server at
        // all (DNS failure, connection reset, captive portal, etc.) — treat this exactly
        // like being offline rather than losing the sale.
        await queueSaleOffline();
        return;
      }

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to process sale");

      const custPref = (checkCust as any)?.preferredInvoiceDelivery;
      const createdInvoice: Invoice = {
        id: json.id,
        invoiceNo: json.invoiceNumber,
        date: new Date(json.date).toLocaleString("en-IN", {
          day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true
        }),
        // The server may have matched the mobile number to a saved customer.
        customerName: json.customer?.name || customerName,
        customerPhone,
        customerEmail: (checkCust as any)?.email || posCustomerEmail.trim() || "",
        preferredInvoiceDelivery: custPref || "ASK_EVERY_TIME",
        items: posCart,
        subtotal: salePayload.subtotal,
        discountAmount: salePayload.discountAmount,
        cgst: salePayload.cgst,
        sgst: salePayload.sgst,
        roundOff: typeof json.roundOff === "number" ? json.roundOff : salePayload.roundOff,
        total: salePayload.total,
        paymentMode: json.paymentMode || salePayload.paymentMode,
        payments: Array.isArray(json.payments) ? json.payments : undefined,
      };

      // "Complete & Print" shows the print preview; "Complete Sale" shows the small receipt popup.
      if (printAfterSaleRef.current) {
        setPrintSale({ id: json.id, invoiceNo: json.invoiceNumber, payments: createdInvoice.payments });
      } else {
        setReceiptInvoice(createdInvoice);
      }
      resetBillScreen();
      setPosCart([]);
      idempotencyKeyRef.current = null;
      setPosCustomerName("");
      setPosCustomerPhone("");
      setPosCustomerEmail("");
      setGlobalDiscount(0);
      setCreditWarningData(null);
      setUseSplitPayment(false);
      setSplitPaymentLines([{ mode: "Cash", amount: "", referenceNo: "" }]);

      await refreshPOSData();

    } catch (err: any) {
      console.error("Sale Error:", err);
      alert(err.message || "Failed to submit sale to server.");
    } finally {
      setSubmitting(false);
    }
  };

  // Barcode: the new item card, the Save popup, and scans from a USB or Bluetooth scanner.
  const canSaveProducts = !!can?.("products.create");
  const newItem = posCart.find(item => String(item.product.id) === barcode.newItemId && item.product.unsaved);
  const saveLine = posCart.find(item => String(item.product.id) === saveItemId && item.product.unsaved);
  const labelLine = posCart.find(item => String(item.product.id) === labelItemId && item.product.unsaved);
  const popupOpen = !!(
    printSale || receiptInvoice || showAddCustomerModal || showShortcutHelp ||
    showCreditWarningModal || showAdminAuthModal || saveLine || labelLine
  );
  useScanner({
    suffix: scanSuffix,
    blocked: popupOpen || isSubmittingSale,
    scanBox: barcodeInputRef,
    onScan: barcode.scan,
  });

  // A paired phone sends its scans here. They are handled exactly like a USB scan.
  const phoneBusy = useRef(false);
  phoneBusy.current = popupOpen || isSubmittingSale;
  const phone = useMobileScanner({
    onScan: barcode.scanFromPhone,
    onLabel: barcode.applyLabel,
    busy: () => phoneBusy.current,
  });

  return (
    <SidebarLayout>
      {/* Offline billing status — only takes screen space when there's something to say
          (actually offline, or a queued sale from earlier that hasn't synced yet). */}
      {(!isOnline || offlineQueue.length > 0) && (
        <div className="fixed top-2 right-4 z-[60] flex flex-col items-end gap-1.5">
          <button
            onClick={() => setShowOfflinePanel(v => !v)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full shadow-lg text-[11px] font-bold ${
              !isOnline ? "bg-rose-600 text-white" : "bg-amber-500 text-white"
            }`}
          >
            {!isOnline ? <WifiOff size={13} /> : <CloudOff size={13} />}
            <span>
              {!isOnline
                ? `Offline${offlineQueue.length ? ` — ${offlineQueue.length} pending` : ""}`
                : `${offlineQueue.length} sale${offlineQueue.length === 1 ? "" : "s"} not yet synced`}
            </span>
          </button>

          {showOfflinePanel && (
            <div className="w-80 max-h-96 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-2xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Offline Sales Queue</span>
                {isOnline && (
                  <button
                    onClick={handleManualSync}
                    disabled={isSyncingOffline || offlineQueue.every(q => q.status === "failed")}
                    className="text-[10px] font-bold text-blue-600 hover:text-blue-800 disabled:opacity-40 flex items-center gap-1"
                  >
                    <RefreshCw size={11} className={isSyncingOffline ? "animate-spin" : ""} />
                    {isSyncingOffline ? "Syncing…" : "Sync Now"}
                  </button>
                )}
              </div>

              {offlineQueue.length === 0 ? (
                <div className="text-[11px] text-slate-400 py-2 text-center">Nothing queued.</div>
              ) : (
                offlineQueue.map(q => (
                  <div
                    key={q.id}
                    className={`border rounded-lg p-2 text-[10px] space-y-1 ${
                      q.status === "failed" ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="flex justify-between font-bold">
                      <span>{q.summary.customerName}</span>
                      <span>{getCurrencySymbol()}{q.summary.total.toFixed(2)}</span>
                    </div>
                    <div className="text-slate-500">{q.summary.itemCount} item(s) — queued {new Date(q.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</div>
                    {q.status === "failed" && (
                      <div className="text-rose-600 font-semibold">⚠ {q.failureReason || "Sync failed — needs review."}</div>
                    )}
                    <div className="flex justify-end">
                      <button
                        onClick={() => handleDiscardQueuedSale(q.id)}
                        className="text-[9px] font-bold text-rose-500 hover:text-rose-700"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <div className={styles.pos}>
        {stage === "products" ? (
          <>
            {/* STEP 1 - choose products */}
            <div className={styles.top}>
              <div>
                <h1 className={styles.title}>POS Billing</h1>
                <div className={styles.steps}>
                  <span className={styles.current}><b>1</b>Select products</span>—<span><b>2</b>Checkout</span>
                </div>
              </div>
              <div className={styles.chips}>
                <div className={styles.chip}>
                  <span className={styles.label}>Invoice number</span>
                  <span className={styles.value}>Assigned on completion</span>
                </div>
                <div className={styles.chip}>
                  <span className={styles.label}>Cashier</span>
                  <span className={styles.value}>{cashierName}</span>
                </div>
                <div className={styles.chip}>
                  <span className={styles.label}>Session date</span>
                  <span className={styles.value}>{currentDateFormatted}</span>
                </div>
                <div className={styles.chip}>
                  <label className={styles.label} htmlFor="pos-warehouse-top">Warehouse</label>
                  <select
                    id="pos-warehouse-top"
                    value={selectedWarehouse}
                    disabled={!canChangeWarehouse}
                    onChange={e => changeWarehouse(e.target.value)}
                  >
                    {warehouseOptions}
                  </select>
                </div>
                <button type="button" className={styles.btn} style={{ height: "auto" }} onClick={() => setShowShortcutHelp(true)}>
                  <Keyboard size={14} />
                  Shortcuts
                </button>
              </div>
            </div>

            <div className={styles.tools}>
              <div className={styles.searchRow}>
                <label className={styles.search}>
                  <Search size={15} />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={posSearchQuery}
                    onChange={e => setPosSearchQuery(e.target.value)}
                    placeholder="Search by product name, SKU or barcode... (F2)"
                    aria-label="Search products"
                  />
                </label>
                <label className={styles.scan}>
                  <Scan size={15} />
                  <input
                    ref={barcodeInputRef}
                    type="text"
                    value={barcodeScannerInput}
                    onChange={e => setBarcodeScannerInput(e.target.value)}
                    onKeyDown={handleBarcodeKeyDown}
                    placeholder="Scan barcode (F3)"
                    aria-label="Scan barcode"
                  />
                </label>
                <button type="button" className={styles.btn} style={{ height: 36 }} onClick={() => setCameraOpen(true)}>
                  <Camera size={14} />
                  Camera
                </button>
                <button type="button" className={styles.btn} style={{ height: 36 }} onClick={() => setShowPhonePanel(true)}>
                  <Smartphone size={14} />
                  Mobile Scanner
                  {phone.status?.state === "connected" && <span className={barcodeStyles.dot} aria-label="Phone connected" />}
                </button>
              </div>
              <p className={barcodeStyles.ready}>
                <span className={barcodeStyles.dot} />
                Scanner ready — you do not need to click the scan box first.
                {phone.status?.state === "connected" && " Phone connected."}
              </p>

              <div className={styles.pills}>
                {["All", ...categoriesList].map(cat => (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selectedCategory === cat}
                    className={selectedCategory === cat ? styles.pillOn : styles.pill}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat === "All" ? "All Products" : cat}
                  </button>
                ))}
              </div>

              {heldBills.length > 0 && (
                <div className={styles.held}>
                  <Pause size={13} />
                  <span>Held bills ({heldBills.length})</span>
                  {heldBills.map(b => (
                    <button key={b.id} type="button" className={styles.heldBill} onClick={() => handleRestoreHeldBill(b)}>
                      <FolderOpen size={12} />
                      {b.customerName} · {b.date}
                    </button>
                  ))}
                </div>
              )}

              {warehousesList.length === 0 && (
                <div className={styles.warning}>
                  <AlertTriangle size={14} />
                  No warehouse configured. Please create a warehouse before billing.
                </div>
              )}
              {!selectedWarehouse && warehousesList.length > 0 && (
                <div className={styles.warning}>
                  <AlertTriangle size={14} />
                  Select a warehouse to begin billing.
                </div>
              )}
            </div>

            <div className={styles.grid}>
              {filteredProducts.map(p => {
                const whStock = selectedWarehouse ? getWarehouseStock(p.id) : p.stock;
                return (
                  <ProductCard
                    key={p.id}
                    name={p.name}
                    sku={p.sku}
                    imageUrl={p.imageUrl}
                    priceText={money(p.sellingPrice)}
                    stock={whStock}
                    minStock={p.minStock}
                    unit={p.unit}
                    outOfStock={!!selectedWarehouse && whStock <= 0}
                    inCart={posCart.find(item => item.product.id === p.id)?.quantity ?? 0}
                    fallbackIcon={getCategoryIcon(p.category)}
                    onAdd={quantity => handleAddProductToCart(p, quantity)}
                  />
                );
              })}
              {filteredProducts.length === 0 && <p className={styles.noProducts}>No products match your search.</p>}
            </div>

            <div className={styles.cartbar}>
              <div className={styles.sums}>
                <div><span className={styles.label}>Selected items</span><b>{posCart.length}</b></div>
                <div><span className={styles.label}>Total quantity</span><b>{totalQuantity}</b></div>
                <div className={styles.money}><span className={styles.label}>Estimated subtotal</span><b>{money(billSummary.subtotal)}</b></div>
              </div>
              <div className={styles.actions}>
                <button type="button" className={`${styles.btn} ${styles.big}`} disabled={isCartEmpty} onClick={handleHoldBill}>
                  <Pause size={14} />
                  Hold <kbd>F4</kbd>
                </button>
                <button type="button" className={`${styles.btn} ${styles.big}`} disabled={isCartEmpty} onClick={() => setShowCartDrawer(true)}>
                  <ShoppingCart size={15} />
                  View Cart
                </button>
                <button type="button" className={`${styles.btnRoyal} ${styles.big} ${styles.wide}`} disabled={isCartEmpty} onClick={goToCheckout}>
                  Proceed to Checkout <kbd>F8</kbd>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            {/* STEP 2 - customer, payment and completion for the same cart */}
            <div className={styles.top}>
              <div>
                <h1 className={styles.title}>Checkout</h1>
                <div className={styles.steps}>
                  <span><b>1</b>Select products</span>—<span className={styles.current}><b>2</b>Checkout</span>
                </div>
              </div>
              <div className={styles.chips}>
                <button type="button" className={styles.btn} onClick={() => setStage("products")}>
                  <ArrowLeft size={14} />
                  Return to Product Selection
                </button>
                <button type="button" className={styles.btn} disabled={isCartEmpty} onClick={handleHoldBill}>
                  <Pause size={13} />
                  Hold Bill (F4)
                </button>
                <button type="button" className={styles.btn} onClick={() => setShowShortcutHelp(true)} aria-label="Keyboard shortcuts">
                  <Keyboard size={14} />
                </button>
              </div>
            </div>

            <div className={styles.checkout}>
              <div className={styles.col}>
                <div className={`${styles.sec} ${styles.invoice}`}>
                  <div>
                    <span className={styles.label}>Invoice number</span>
                    <span className={styles.value}>Assigned on completion</span>
                  </div>
                  <div>
                    <span className={styles.label}>Date</span>
                    <span className={styles.value}>{currentDateFormatted}</span>
                  </div>
                  <div>
                    <span className={styles.label}>Cashier</span>
                    <span className={styles.value}>{cashierName}</span>
                  </div>
                  <div>
                    <label className={styles.label} htmlFor="pos-warehouse">
                      Warehouse{autoSelectedSource ? ` (${autoSelectedSource})` : ""}
                    </label>
                    <select
                      id="pos-warehouse"
                      className={styles.field}
                      value={selectedWarehouse}
                      disabled={!canChangeWarehouse}
                      onChange={e => changeWarehouse(e.target.value)}
                    >
                      {warehouseOptions}
                    </select>
                  </div>
                </div>

                <div className={`${styles.sec} ${styles.items}`}>
                  <h2 className={styles.heading}><ShoppingCart size={14} />Selected products ({posCart.length})</h2>
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr>
                          <th>Product</th>
                          <th>Quantity</th>
                          <th className={styles.right}>Unit price</th>
                          <th className={styles.right}>GST</th>
                          <th className={`${styles.right} ${styles.hideNarrow}`}>Discount</th>
                          <th className={styles.right}>Line total</th>
                          <th aria-label="Remove" />
                        </tr>
                      </thead>
                      <tbody>
                        {posCart.map(item => {
                          const taxable = item.quantity * item.product.sellingPrice * (1 - item.discountPercent / 100);
                          const lineTotal = taxable + (gstEnabled ? taxable * (item.product.gstRate / 100) : 0);
                          const whStock = getWarehouseStock(item.product.id);
                          return (
                            <tr key={item.product.id}>
                              <td className={styles.productCell}>
                                <b title={item.product.name}>{item.product.name}</b>
                                <span className={styles.sub}>
                                  {item.product.sku}
                                  {selectedWarehouse && !item.product.unsaved && (
                                    <span className={whStock < item.quantity ? styles.short : undefined}> · {whStock} in stock</span>
                                  )}
                                </span>
                                {item.product.unsaved && (
                                  <span className={styles.sub}>
                                    <span className={barcodeStyles.badge}>NOT SAVED</span>{" "}
                                    {canSaveProducts && (
                                      <button type="button" className={barcodeStyles.link} onClick={() => setSaveItemId(String(item.product.id))}>
                                        Save
                                      </button>
                                    )}
                                  </span>
                                )}
                              </td>
                              <td>{quantityControl(item)}</td>
                              <td className={styles.right}>
                                {item.product.unsaved ? (
                                  <PriceInput
                                    value={item.product.sellingPrice}
                                    label={`Price of ${item.product.name}`}
                                    onChange={sellingPrice => barcode.updateUnsaved(item.product.id, { sellingPrice, priceSuggested: false })}
                                  />
                                ) : (
                                  money(item.product.sellingPrice)
                                )}
                                {item.product.unsaved && (item.product.mrp ?? 0) > 0 && (
                                  <span className={item.product.sellingPrice > (item.product.mrp ?? 0) ? styles.short : styles.sub}>
                                    MRP {money(item.product.mrp ?? 0)}{item.product.sellingPrice > (item.product.mrp ?? 0) ? " — price is above it" : ""}
                                  </span>
                                )}
                              </td>
                              <td className={styles.right}>
                                {!gstEnabled ? "—" : item.product.unsaved ? (
                                  <GstSelect
                                    value={item.product.gstRate}
                                    label={`GST of ${item.product.name}`}
                                    onChange={gstRate => barcode.updateUnsaved(item.product.id, { gstRate })}
                                  />
                                ) : (
                                  `${item.product.gstRate}%`
                                )}
                              </td>
                              <td className={`${styles.right} ${styles.hideNarrow}`}>{item.discountPercent}%</td>
                              <td className={styles.right}><b>{money(lineTotal)}</b></td>
                              <td className={styles.right}>
                                <button type="button" className={styles.remove} aria-label={`Remove ${item.product.name}`} onClick={() => handleRemoveFromCart(item.product.id)}>
                                  <Trash2 size={14} />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {isCartEmpty && (
                          <tr>
                            <td colSpan={7} className={styles.empty}>No products in this bill. Return to product selection to add some.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                  {posCart.some(item => item.product.unsaved && !(item.product.sellingPrice > 0)) && (
                    <p className={styles.sub} role="status">The bill cannot be completed until every new item has a price.</p>
                  )}
                  {posCart.some(item => item.product.unsaved && (item.product.mrp ?? 0) > 0 && item.product.sellingPrice > (item.product.mrp ?? 0)) && (
                    <p className={styles.short} role="alert">A selling price is above its MRP. Lower it to the MRP or less before completing the bill.</p>
                  )}
                </div>

                <div className={styles.sec}>
                  <h2 className={styles.heading}><UserCheck size={14} />Customer</h2>
                  <div className={styles.customer}>
                    <div className={styles.finder}>
                      <label className={styles.label} htmlFor="pos-customer-find">Find existing customer</label>
                      <input
                        id="pos-customer-find"
                        className={styles.field}
                        value={customerQuery}
                        onChange={e => setCustomerQuery(e.target.value)}
                        placeholder="Name or mobile..."
                        autoComplete="off"
                      />
                      {customerQuery.trim() && (
                        <div className={styles.matches}>
                          {customerMatches.map(c => (
                            <button key={c.id} type="button" onClick={() => selectCustomer(c)}>
                              {c.name}{c.phone ? ` · ${c.phone}` : ""}
                            </button>
                          ))}
                          {customerMatches.length === 0 && <p>No customer found.</p>}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className={styles.label} htmlFor="pos-customer-name">Customer name</label>
                      <input
                        id="pos-customer-name"
                        className={`${styles.field} ${linkedCustomer ? styles.fieldSaved : mobileState === "new" && !posCustomerName.trim() ? styles.fieldAsk : ""}`}
                        value={linkedCustomer ? linkedCustomer.name : posCustomerName}
                        onChange={e => { setPosCustomerName(e.target.value); setPosCustomerId(null); }}
                        readOnly={!!linkedCustomer}
                        title={linkedCustomer ? "Saved customer. Change the name on the Customers page, or press Walk-in to clear." : undefined}
                        placeholder="Walk-in Customer"
                        autoComplete="off"
                      />
                    </div>
                    <div className={styles.mobile}>
                      <label className={styles.label} htmlFor="pos-customer-phone">Mobile number</label>
                      <input
                        id="pos-customer-phone"
                        className={`${styles.field} ${linkedCustomer ? styles.fieldSaved : mobileState === "invalid" ? styles.fieldBad : ""}`}
                        value={posCustomerPhone}
                        onChange={e => {
                          // A saved customer's name must never stay behind for a different number.
                          if (linkedCustomer) setPosCustomerName("");
                          setPosCustomerPhone(e.target.value);
                          setPosCustomerId(null);
                        }}
                        placeholder="10-digit mobile"
                        inputMode="tel"
                        autoComplete="off"
                      />
                      {linkedCustomer ? (
                        <Check size={14} className={styles.markOk} />
                      ) : mobileState === "invalid" ? (
                        <AlertCircle size={14} className={styles.markBad} />
                      ) : mobileState === "checking" ? (
                        <Loader2 size={14} className={`${styles.markWait} animate-spin`} />
                      ) : null}
                    </div>
                    <div className={styles.actions}>
                      <button type="button" className={styles.btn} onClick={clearCustomer}>Walk-in</button>
                      <button type="button" className={styles.btn} onClick={() => setShowAddCustomerModal(true)}>
                        <UserPlus size={13} />
                        New
                      </button>
                    </div>
                  </div>
                  <div role="status">
                    {linkedCustomer ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeOld}`}><Check size={11} strokeWidth={3} />Existing Customer</span>
                        Credit limit {money(linkedCustomer.creditLimit || 0)} · Due {money(linkedCustomer.outstandingCredit || 0)}
                      </p>
                    ) : mobileState === "incomplete" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeWait}`}>{mobile.digits.length} of 10 digits</span>
                      </p>
                    ) : mobileState === "invalid" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeBad}`}>Invalid number</span>
                        Enter 10 digits starting with 6, 7, 8 or 9. Customer will not be saved.
                      </p>
                    ) : mobileState === "checking" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeWait}`}>Checking…</span>
                      </p>
                    ) : mobileState === "new" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeNew}`}>New Customer</span>
                        {mobileCheck?.canCreate === false
                          ? "Your login cannot save new customers."
                          : isCreditSale
                          ? "Press New to save this customer before a credit sale."
                          : posCustomerName.trim()
                          ? "Will be saved when the sale is completed."
                          : "Type a name to save this customer."}
                      </p>
                    ) : mobileState === "inactive" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeWarn}`}>Inactive customer</span>
                        Not linked. Activate them on the Customers page.
                      </p>
                    ) : mobileState === "several" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeWarn}`}>Shared number</span>
                        Choose the customer in Find existing customer.
                      </p>
                    ) : mobileState === "failed" ? (
                      <p className={styles.status}>
                        <span className={`${styles.badge} ${styles.badgeWarn}`}>Could not check</span>
                        You can still complete the sale.
                        <button type="button" className={styles.retry} onClick={() => setMobileRetry(n => n + 1)}>Retry</button>
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className={styles.col}>
                <div className={styles.sec}>
                  <h2 className={styles.heading}>Discount on bill</h2>
                  <label className={styles.discount}>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      className={styles.field}
                      value={globalDiscount}
                      onFocus={e => e.currentTarget.select()}
                      onChange={e => setGlobalDiscount(Math.min(100, Math.max(0, parseFloat(e.target.value) || 0)))}
                      aria-label="Discount percent"
                    />
                    %
                  </label>
                </div>

                <div className={styles.sec}>
                  <h2 className={styles.heading}>Payment method</h2>
                  <div className={styles.pay}>
                    {PAYMENT_OPTIONS.map(({ key, Icon }) => {
                      const on = key === "Split" ? useSplitPayment : !useSplitPayment && posPaymentMode === key;
                      return (
                        <button key={key} type="button" aria-pressed={on} className={on ? styles.methodOn : styles.method} onClick={() => choosePayment(key)}>
                          <Icon size={15} />
                          {key}
                        </button>
                      );
                    })}
                  </div>

                  {useSplitPayment && (
                    <div className={styles.split}>
                      {splitPaymentLines.map((line, idx) => (
                        <div key={idx} className={styles.splitRow}>
                          <select
                            className={styles.field}
                            value={line.mode}
                            aria-label={`Payment ${idx + 1} method`}
                            onChange={e => {
                              const next = [...splitPaymentLines];
                              next[idx] = { ...next[idx], mode: e.target.value as typeof line.mode };
                              setSplitPaymentLines(next);
                            }}
                          >
                            {(["Cash", "UPI", "Card", "Bank"] as const).map(mode => (
                              <option key={mode} value={mode}>{mode}</option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className={styles.field}
                            placeholder="Amount"
                            aria-label={`Payment ${idx + 1} amount`}
                            value={line.amount}
                            onChange={e => {
                              const next = [...splitPaymentLines];
                              next[idx] = { ...next[idx], amount: e.target.value };
                              setSplitPaymentLines(next);
                            }}
                          />
                          {splitPaymentLines.length > 1 && (
                            <button type="button" className={styles.remove} aria-label="Remove payment line" onClick={() => setSplitPaymentLines(splitPaymentLines.filter((_, i) => i !== idx))}>
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      ))}
                      <button type="button" className={styles.link} onClick={() => setSplitPaymentLines([...splitPaymentLines, { mode: "UPI", amount: "", referenceNo: "" }])}>
                        + Add payment line
                      </button>
                      <div className={splitPaymentRemaining === 0 ? styles.balanceOk : styles.balance}>
                        {splitPaymentRemaining === 0
                          ? "Fully allocated"
                          : splitPaymentRemaining > 0
                          ? `Remaining: ${money(splitPaymentRemaining)}`
                          : `Over by: ${money(Math.abs(splitPaymentRemaining))}`}
                      </div>
                    </div>
                  )}
                </div>

                <div className={styles.sec}>
                  <h2 className={styles.heading}>Bill summary</h2>
                  <div className={styles.line}><span>Subtotal</span><span>{money(billSummary.subtotal)}</span></div>
                  <div className={styles.line}><span>Discount</span><span>- {money(billSummary.discountVal)}</span></div>
                  {gstEnabled && (
                    <>
                      <div className={styles.line}><span>CGST</span><span>{money(billSummary.cgst)}</span></div>
                      <div className={styles.line}><span>SGST</span><span>{money(billSummary.sgst)}</span></div>
                    </>
                  )}
                  <div className={styles.line}>
                    <span>Round off</span>
                    <span>{billSummary.roundOff < 0 ? "- " : "+ "}{money(Math.abs(billSummary.roundOff))}</span>
                  </div>
                  <div className={styles.grand}><span>GRAND TOTAL</span><span>{money(billSummary.finalTotal)}</span></div>
                </div>

                <div className={styles.finish}>
                  <button type="button" id="pos-save-sale-btn" className={styles.btnRoyal} disabled={!canComplete} onClick={() => completeSale(true)}>
                    <Printer size={15} />
                    {isSubmittingSale ? "Saving..." : "Complete & Print Bill"} <kbd>F8</kbd>
                  </button>
                  <button type="button" className={styles.btnPrimary} disabled={!canComplete} onClick={() => completeSale(false)}>
                    <CheckCircle size={15} />
                    Complete Sale
                  </button>
                  <div className={styles.two}>
                    <button type="button" className={styles.btnDanger} disabled={isCartEmpty || isSubmittingSale} onClick={handleClearCart}>
                      Cancel Sale (F9)
                    </button>
                    <button type="button" className={styles.btn} onClick={() => setStage("products")}>
                      Add more products
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Cart drawer (step 1) */}
      {showCartDrawer && (
        <>
          <div className={styles.backdrop} onClick={() => setShowCartDrawer(false)} />
          <div className={styles.drawer} role="dialog" aria-label="Cart">
            <div className={styles.drawerHead}>
              <span>Cart ({posCart.length})</span>
              <button type="button" className={styles.btn} onClick={() => setShowCartDrawer(false)}>Close</button>
            </div>
            <div className={styles.drawerList}>
              {posCart.map(item => (
                <div key={item.product.id} className={styles.drawerItem}>
                  <div className={styles.drawerName}>
                    <b title={item.product.name}>{item.product.name}</b>
                    {item.product.unsaved ? (
                      <span className={styles.sub}>
                        <span className={barcodeStyles.badge}>NOT SAVED</span>{" "}
                        <PriceInput
                          value={item.product.sellingPrice}
                          label={`Price of ${item.product.name}`}
                          onChange={sellingPrice => barcode.updateUnsaved(item.product.id, { sellingPrice, priceSuggested: false })}
                        />{" "}
                        {canSaveProducts && (
                          <button type="button" className={barcodeStyles.link} onClick={() => setSaveItemId(String(item.product.id))}>
                            Save
                          </button>
                        )}
                      </span>
                    ) : (
                      <span className={styles.sub}>{money(item.product.sellingPrice)} each</span>
                    )}
                  </div>
                  <div className={styles.actions}>
                    {quantityControl(item)}
                    <button type="button" className={styles.remove} aria-label={`Remove ${item.product.name}`} onClick={() => handleRemoveFromCart(item.product.id)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
              {isCartEmpty && <p className={styles.empty}>Your cart is empty.</p>}
            </div>
            <div className={styles.drawerFoot}>
              <div className={styles.line}><span>Estimated subtotal</span><span>{money(billSummary.subtotal)}</span></div>
              <button type="button" className={`${styles.btnRoyal} ${styles.big}`} disabled={isCartEmpty} onClick={goToCheckout}>
                Proceed to Checkout
              </button>
            </div>
          </div>
        </>
      )}

      {/* Credit Limit Exceeded Warning Modal */}
      {showCreditWarningModal && creditWarningData && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-rose-100">
            <div className="flex items-center gap-3 text-rose-600 border-b border-rose-50 pb-3">
              <ShieldAlert size={28} />
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Credit Limit Exceeded</h3>
                <p className="text-xs text-slate-500">Customer credit threshold limit violation</p>
              </div>
            </div>

            <div className="bg-rose-50/60 border border-rose-100 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between font-semibold">
                <span className="text-slate-500">Customer:</span>
                <span className="text-slate-900 font-bold">{creditWarningData.customerName}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span className="text-slate-500">Credit Limit:</span>
                <span className="text-slate-900 font-mono">{fmtINR(creditWarningData.creditLimit)}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span className="text-slate-500">Current Outstanding:</span>
                <span className="text-slate-900 font-mono">{fmtINR(creditWarningData.outstanding)}</span>
              </div>
              <div className="flex justify-between font-semibold border-t border-rose-100 pt-2 text-rose-700 font-bold">
                <span>Exceeded By:</span>
                <span className="font-mono">{fmtINR(creditWarningData.exceededBy)}</span>
              </div>
            </div>

            <p className="text-xs text-slate-600 font-medium">
              Admin authentication is required to override credit limit for this transaction.
            </p>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowCreditWarningModal(false)}
                className="flex-1 py-2.5 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowCreditWarningModal(false);
                  setShowAdminAuthModal(true);
                }}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-extrabold shadow-sm"
              >
                Admin Override
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Auth Override Modal */}
      {showAdminAuthModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <form onSubmit={handleAdminOverrideSubmit} className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="font-extrabold text-base text-slate-900 flex items-center gap-2">
                <ShieldAlert size={20} className="text-amber-500" />
                <span>Admin Override Authorization</span>
              </h3>
              <button type="button" onClick={() => setShowAdminAuthModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Admin Email / Username</label>
                <input
                  type="email"
                  required
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  placeholder="admin@billmaster.com"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Admin Password</label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase block mb-1">Reason for Override</label>
                <textarea
                  required
                  rows={2}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Customer promised payment in 3 days..."
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-slate-800 font-semibold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdminAuthModal(false)}
                className="flex-1 py-2 border border-slate-200 hover:bg-slate-50 rounded-xl text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-extrabold shadow-sm"
              >
                Authorize Override
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <form onSubmit={handleAddCustomerSubmit} className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <UserPlus size={16} className="text-emerald-500" />
                <span>Quick Add Customer</span>
              </h3>
              <button type="button" onClick={() => setShowAddCustomerModal(false)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <label className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  placeholder="Rahul Sharma"
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Phone Number</label>
                <input
                  type="text"
                  required
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddCustomerModal(false)}
                className="flex-1 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-xs font-bold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingCustomer}
                className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-extrabold shadow-sm"
              >
                {isSavingCustomer ? "Saving..." : "Save & Select"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Shortcuts Modal */}
      {showShortcutHelp && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-3">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2.5">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <Keyboard size={16} className="text-emerald-500" />
                <span>Keyboard Shortcuts Reference</span>
              </h3>
              <button onClick={() => setShowShortcutHelp(false)} className="text-slate-400 hover:text-slate-600">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2 text-xs font-semibold text-slate-700">
              <div className="flex justify-between items-center py-1 border-b border-slate-50">
                <span>Focus Search Input</span>
                <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">F2</kbd>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-50">
                <span>Focus Barcode Scanner</span>
                <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">F3</kbd>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-50">
                <span>Hold Active Cart</span>
                <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">F4</kbd>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-50">
                <span>Checkout, then Complete &amp; Print</span>
                <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">F8</kbd>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-50">
                <span>Cancel Sale</span>
                <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">F9</kbd>
              </div>
              <div className="flex justify-between items-center py-1">
                <span>Close Popups</span>
                <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded font-mono text-[10px]">Esc</kbd>
              </div>
              <label className="flex justify-between items-center py-1 border-t border-slate-100">
                <span>Barcode scanner ends with</span>
                <select
                  className="px-2 py-0.5 bg-slate-100 border border-slate-200 rounded text-[11px]"
                  value={scanSuffix}
                  onChange={e => {
                    const next = e.target.value as ScanSuffix;
                    setScanSuffix(next);
                    localStorage.setItem("bm_scanner_suffix", next);
                  }}
                >
                  <option value="Enter">Enter (normal)</option>
                  <option value="Tab">Tab</option>
                </select>
              </label>
            </div>

            <button
              onClick={() => setShowShortcutHelp(false)}
              className="w-full py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {showPhonePanel && (
        <MobileScannerPanel
          status={phone.status}
          path={phone.path}
          addresses={phone.addresses}
          error={phone.error}
          starting={phone.starting}
          onStart={phone.start}
          onDisconnect={phone.disconnect}
          onClose={() => setShowPhonePanel(false)}
        />
      )}

      {cameraOpen && (
        <CameraScanner
          doneText={`Done — ${totalQuantity} item${totalQuantity === 1 ? "" : "s"} · ${money(billSummary.finalTotal)}`}
          onScan={barcode.scan}
          onClose={() => setCameraOpen(false)}
        />
      )}

      <PerfPanel />

      {!popupOpen && (
        <ScanDock
          // On checkout the buttons are at the bottom, and the table already has the price boxes.
          atTop={stage === "checkout" && !cameraOpen}
          notice={barcode.notice}
          newItem={cameraOpen || (stage === "products" && !showCartDrawer) ? newItem : undefined}
          gstEnabled={gstEnabled}
          canSave={canSaveProducts}
          money={money}
          onRetry={barcode.scan}
          onDismiss={barcode.dismissNotice}
          onName={name => newItem && barcode.updateUnsaved(newItem.product.id, { name, nameEdited: true })}
          onPrice={sellingPrice => newItem && barcode.updateUnsaved(newItem.product.id, { sellingPrice, priceSuggested: false })}
          onMrp={mrp => newItem && barcode.setMrp(newItem.product.id, mrp, "Entered", "Entered by cashier")}
          onScanLabel={newItem ? () => setLabelItemId(String(newItem.product.id)) : undefined}
          onGst={gstRate => newItem && barcode.updateUnsaved(newItem.product.id, { gstRate })}
          onRemove={() => newItem && handleRemoveFromCart(newItem.product.id)}
          onSave={() => newItem && setSaveItemId(String(newItem.product.id))}
          onClose={barcode.closeNewItem}
          newItemFromPhone={barcode.newItemFromPhone}
        />
      )}

      {labelLine && (
        <LabelScanner
          onCancel={() => setLabelItemId(null)}
          onDone={result => {
            barcode.setMrp(
              labelLine.product.id,
              result.mrp,
              result.source === "ocr" ? "Verified" : "Entered",
              result.source === "ocr" ? "Label OCR (confirmed by cashier)" : "Entered by cashier"
            );
            setLabelItemId(null);
          }}
        />
      )}

      {saveLine && (
        <RegisterProductModal
          line={saveLine}
          categories={categoriesList}
          warehouse={warehousesList.find(w => w.name === selectedWarehouse)}
          products={products.filter(p => p.status === "Active")}
          canLink={!!can?.("products.edit")}
          onDone={(product, stock, packSize) => {
            barcode.replaceLine(saveLine.product.id, product, stock, packSize);
            setSaveItemId(null);
          }}
          onClose={() => setSaveItemId(null)}
        />
      )}

      {printSale && (
        <InvoicePrintPreview
          saleId={printSale.id}
          invoiceNo={printSale.invoiceNo}
          payments={printSale.payments}
          cashierName={cashierName}
          onClose={() => setPrintSale(null)}
        />
      )}

      {/* Sale Receipt Modal — "Tax Invoice Thermal" paper-roll receipt style */}
      {receiptInvoice && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="max-w-[340px] w-full max-h-[92vh] overflow-y-auto shadow-2xl">

            {/* Torn top edge */}
            <div
              className="h-2.5 bg-white"
              style={{
                WebkitMaskImage: "linear-gradient(-45deg, transparent 7px, #000 0), linear-gradient(45deg, transparent 7px, #000 0)",
                maskImage: "linear-gradient(-45deg, transparent 7px, #000 0), linear-gradient(45deg, transparent 7px, #000 0)",
                WebkitMaskSize: "14px 14px",
                maskSize: "14px 14px",
                WebkitMaskRepeat: "repeat-x",
                maskRepeat: "repeat-x",
              }}
            />

            <div className="bg-white text-[#1a1a1a] font-mono px-5 pt-3">

              {/* Store Letterhead */}
              <div className="text-center">
                <div className="text-sm font-bold">{storeName || "BillMaster"}</div>
                <div className="text-[9px] mt-1 leading-relaxed">
                  Retail &amp; Electronics
                  {gstNumber && <><br />GST REG. NO {gstNumber}</>}
                </div>
              </div>

              <div className="border-t-[1.5px] border-[#1a1a1a] my-2.5" />

              {receiptInvoice.offlinePending && (
                <div className="text-center text-[9px] font-bold border border-[#1a1a1a] py-1 mb-1.5">
                  ⚠ OFFLINE — NOT YET SYNCED. REF: {receiptInvoice.invoiceNo}
                </div>
              )}

              <div className="flex justify-between text-[9px] mb-0.5">
                <span>CASHIER: {cashierName}</span>
                <span>{receiptInvoice.invoiceNo}</span>
              </div>
              <div className="flex justify-between text-[9px] mb-0.5">
                <span>{receiptInvoice.date}</span>
              </div>

              <div className="border-t border-dashed border-[#1a1a1a] my-2.5" />

              {/* Itemized Product Table */}
              <div className="grid grid-cols-[1.4fr_.4fr_.7fr_.5fr_.8fr] text-[8px] font-bold pb-1 border-b border-[#1a1a1a] mb-1">
                <span>DESCR.</span><span className="text-right">QTY</span><span className="text-right">PRICE</span><span className="text-right">VAT</span><span className="text-right">AMOUNT</span>
              </div>
              {receiptInvoice.items.map(item => (
                <div key={item.product.id} className="grid grid-cols-[1.4fr_.4fr_.7fr_.5fr_.8fr] text-[9.5px] py-0.5">
                  <span className="truncate pr-1">{item.product.name}</span>
                  <span className="text-right">{item.quantity}</span>
                  <span className="text-right">{item.product.sellingPrice.toFixed(2)}</span>
                  <span className="text-right">{item.product.gstRate}</span>
                  <span className="text-right">{(item.product.sellingPrice * item.quantity).toFixed(2)}</span>
                </div>
              ))}

              <div className="border-t border-dashed border-[#1a1a1a] my-2.5" />

              {/* Totals */}
              <div className="text-[10px]">
                <div className="flex justify-between py-0.5"><span>SUBTOTAL</span><span>{receiptInvoice.subtotal.toFixed(2)}</span></div>
                {receiptInvoice.discountAmount > 0 && (
                  <div className="flex justify-between py-0.5"><span>DISCOUNT</span><span>-{receiptInvoice.discountAmount.toFixed(2)}</span></div>
                )}
                <div className="flex justify-between py-0.5"><span>CGST</span><span>{receiptInvoice.cgst.toFixed(2)}</span></div>
                <div className="flex justify-between py-0.5"><span>SGST</span><span>{receiptInvoice.sgst.toFixed(2)}</span></div>
                {!!receiptInvoice.roundOff && receiptInvoice.roundOff !== 0 && (
                  <div className="flex justify-between py-0.5">
                    <span>ROUND OFF</span>
                    <span>{receiptInvoice.roundOff > 0 ? "+" : "-"}{Math.abs(receiptInvoice.roundOff).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-[13px] pt-1.5 mt-1 border-t-[1.5px] border-[#1a1a1a]">
                  <span>TOTAL</span><span>{getCurrencySymbol()}{receiptInvoice.total.toFixed(2)}</span>
                </div>
              </div>

              {receiptInvoice.payments && receiptInvoice.payments.length > 0 ? (
                <div className="mt-2.5 space-y-0.5">
                  <div className="text-[9px] font-bold">PAID VIA (SPLIT)</div>
                  {receiptInvoice.payments.map((p, i) => (
                    <div key={i} className="flex justify-between text-[9px]">
                      <span>{p.mode.toUpperCase()}{p.referenceNo ? ` (${p.referenceNo})` : ""}</span>
                      <span>{getCurrencySymbol()}{Number(p.amount).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex justify-between text-[9px] mt-2.5">
                  <span>PAID VIA</span><span>{receiptInvoice.paymentMode.toUpperCase()}</span>
                </div>
              )}

              <div className="text-center text-[11px] font-bold tracking-[.15em] mt-4">* THANK YOU *</div>
              <div className="text-center text-[8.5px] mb-1.5">HAVE A NICE DAY</div>
              <div className="text-center text-[7.5px] text-[#666] leading-relaxed mb-3.5">
                This is a computer-generated tax invoice.<br />Goods exchangeable within 7 days with receipt.
              </div>

              {/* Barcode (deterministic bars from invoice number) */}
              <div className="flex items-end justify-center gap-[1.5px] h-8 mb-1.5">
                {Array.from({ length: 20 }).map((_, i) => {
                  const ch = receiptInvoice.invoiceNo.charCodeAt(i % receiptInvoice.invoiceNo.length) || 65;
                  const h = 35 + (ch % 65);
                  return <span key={i} className="w-[2px] bg-[#1a1a1a]" style={{ height: `${h}%` }} />;
                })}
              </div>
              <div className="text-center text-[8.5px] tracking-[.1em] pb-3.5">{receiptInvoice.invoiceNo}</div>
            </div>

            {/* Receipt actions */}
            <div className="bg-[#F4F4F4] border-t-[1.5px] border-dashed border-[#1a1a1a] px-5 pt-3 pb-2 font-sans">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  onClick={printReceipt}
                  className="py-1.5 border border-[#1a1a1a] text-[#1a1a1a] text-[9px] font-bold flex items-center justify-center gap-1"
                >
                  <Printer size={11} />
                  <span>PRINT</span>
                </button>
                <button
                  onClick={() => {
                    if (receiptInvoice.offlinePending) {
                      alert("This sale hasn't synced to the server yet (no connection) — a downloadable copy will be available once it syncs.");
                      return;
                    }
                    window.open(`/receipts/${receiptInvoice.id}`, "_blank");
                  }}
                  className="py-1.5 border border-[#1a1a1a] text-[#1a1a1a] text-[9px] font-bold flex items-center justify-center gap-1"
                >
                  <Download size={11} />
                  <span>DOWNLOAD</span>
                </button>
                <button
                  onClick={() => setReceiptInvoice(null)}
                  className="py-1.5 border border-[#1a1a1a] text-[#1a1a1a] text-[9px] font-bold text-center"
                >
                  DONE
                </button>
              </div>
            </div>

            {/* Torn bottom edge */}
            <div
              className="h-2.5 bg-[#F4F4F4]"
              style={{
                WebkitMaskImage: "linear-gradient(-45deg, transparent 7px, #000 0), linear-gradient(45deg, transparent 7px, #000 0)",
                maskImage: "linear-gradient(-45deg, transparent 7px, #000 0), linear-gradient(45deg, transparent 7px, #000 0)",
                WebkitMaskSize: "14px 14px",
                maskSize: "14px 14px",
                WebkitMaskRepeat: "repeat-x",
                maskRepeat: "repeat-x",
              }}
            />
          </div>
        </div>
      )}

    </SidebarLayout>
  );
}
