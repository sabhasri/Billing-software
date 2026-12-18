// SSR-safe Local Storage Synchronization Store for BillMaster

export interface Product {
  id: number | string;
  name: string;
  sku: string;
  barcode: string;
  brand?: string;
  category: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  stock: number;
  minStock: number;
  batchNo: string;
  expiryDate: string;
  status: "Active" | "Inactive";
  imageUrl?: string | null;
  manufacturerBarcode?: string;
  internalBarcode?: string;
  // Extra barcodes; packSize is how many units one scan adds.
  barcodes?: { code: string; packSize: number }[];
  // Billed from an unknown barcode and not saved to Products (exists only on this bill).
  unsaved?: boolean;
  nameEdited?: boolean;
  // The printed MRP (0 or missing = not known) and where it came from. Kept apart from the selling price.
  mrp?: number;
  mrpStatus?: "Verified" | "Entered" | "";
  mrpSource?: string;
  // The selling price was filled in from a verified MRP and has not been changed by the cashier yet.
  priceSuggested?: boolean;
  // Details found on the internet for an unsaved item. Reference only.
  lookup?: "searching" | "found" | "none" | "busy" | "failed";
  details?: {
    quantity: string;
    category: string;
    description: string;
    manufacturer: string;
    source: string;
    retrievedAt: string;
    alternatives: { source: string; name: string; brand?: string; quantity?: string }[];
    // Which source gave the name, brand and size, and where two sources gave different values.
    fieldSources?: { name: string; brand?: string; quantity?: string };
    conflicts?: { field: "brand" | "quantity"; values: { source: string; value: string }[] }[];
  };
}

export interface SaleItem {
  product: Product;
  quantity: number;
  discountPercent: number;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  date: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  preferredInvoiceDelivery?: string;
  items: SaleItem[];
  subtotal: number;
  discountAmount: number;
  cgst: number;
  sgst: number;
  roundOff?: number;
  total: number;
  paymentMode: "Cash" | "UPI" | "Card" | "Credit" | "Split";
  // Only present for a sale paid across more than one mode (e.g. part Cash, part UPI).
  payments?: { mode: string; amount: number; referenceNo?: string | null }[];
  // True only for a receipt generated from an offline-queued sale that hasn't synced to the
  // server yet — its `id`/`invoiceNo` are a temporary local reference (e.g. "OFFLINE-AB12CD34"),
  // not a real invoice number, until the sale actually syncs. See src/lib/pos/offlineQueue.ts.
  offlinePending?: boolean;
}

export interface Customer {
  id: number | string;
  name: string;
  phone: string;
  address: string;
  gstNumber: string;
  customerType: "Retail" | "Wholesale" | "Credit";
  creditLimit: number;
  outstandingCredit: number;
  totalPurchases: number;
  totalPaid: number;
  lastPurchaseDate: string;
  status: "Active" | "Inactive";
  joinedDate: string;
}

export interface CustomerPayment {
  id: string;
  customerId: number | string;
  date: string;
  method: "Cash" | "UPI" | "Card" | "Bank Transfer";
  amount: number;
  reference: string;
  note: string;
}

export interface LedgerEntry {
  id: string;
  customerId: number;
  date: string;
  invoiceNo: string;
  description: string;
  debit: number;   // Amount owed (sale)
  credit: number;  // Amount paid (payment)
  balance: number; // Running balance
}

export interface HeldBill {
  id: string;
  date: string;
  customerName: string;
  customerPhone: string;
  cart: SaleItem[];
  paymentMode: "Cash" | "UPI" | "Card" | "Credit";
  globalDiscount: number;
}

export interface Supplier {
  id: number;
  name: string;
  phone: string;
  address: string;
  gstNumber: string;
  supplierType?: "Manufacturer" | "Distributor" | "Wholesaler";
  totalPurchases: number;
  outstandingPayable: number;
  lastPurchaseDate: string;
  status: "Active" | "Inactive";
  joinedDate: string;
  contactPerson?: string; // NEW
  email?: string;        // NEW
}

export interface POItem {
  productId: number;
  productName: string;
  sku: string;
  quantity: number;
  receivedQuantity: number;
  purchasePrice: number;
  gstRate: number;
  total: number;
}

export interface ApprovalHistoryEntry {
  date: string;
  action: string;
  user: string;
  comments: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: number;
  supplierName: string;
  warehouse: string;
  orderDate: string;
  expectedDeliveryDate: string;
  items: POItem[];
  subtotal: number;
  cgst: number;
  sgst: number;
  total: number;
  status: "Draft" | "Pending Approval" | "Approved" | "Ordered" | "Partially Received" | "Completed" | "Cancelled" | "Rejected";
  approvalHistory?: ApprovalHistoryEntry[]; // NEW
}

export interface SupplierPayment {
  id: string;
  supplierId: number;
  date: string;
  method: "Cash" | "UPI" | "Card" | "Bank Transfer";
  amount: number;
  reference: string;
  note: string;
}

export interface SupplierLedgerEntry {
  id: string;
  supplierId: number;
  date: string;
  referenceNo: string;
  description: string;
  debit: number;   // Paid to supplier (reduces payable)
  credit: number;  // Purchase from supplier (increases payable)
  balance: number; // Running payable balance
}

export interface GRNItem {
  productId: number;
  productName: string;
  sku: string;
  orderedQty: number;
  receivedQty: number;
  remainingQty: number;
  batch: string;
  expiry: string;
}

export interface GoodsReceiptNote {
  id: string;
  grnNumber: string;
  poNumber: string; // "Direct" if direct goods receipt
  supplierId: number | string;
  supplierName: string;
  warehouse: string;
  receiptDate: string;
  items: GRNItem[];
  status: "Draft" | "Received" | "Invoiced" | "Completed" | "Cancelled" | string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  details: string;
}

export interface RolePermission {
  role: string;
  isCustom?: boolean;
  permissions: Record<string, Record<string, boolean>>; // category -> action -> allowed
}

export interface SecuritySettings {
  sessionTimeout: number; // minutes
  passwordPolicy: "Low" | "Medium" | "High";
  requireCapital: boolean;
  requireNumber: boolean;
  requireSpecial: boolean;
  twoFactorEnabled: boolean;
}

export interface RoleAuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
}

export interface CreditOverrideLog {
  id: string;
  date: string;
  time: string;
  customerName: string;
  invoiceNo: string;
  cashierName: string;
  adminName: string;
  exceededAmount: number;
  reason: string;
}

const DEFAULT_PRODUCTS: Product[] = [];
const DEFAULT_CUSTOMERS: Customer[] = [];
const DEFAULT_PAYMENTS: CustomerPayment[] = [];
const DEFAULT_LEDGER: LedgerEntry[] = [];
const DEFAULT_INVOICES: Invoice[] = [];

const DEFAULT_SETTINGS = {
  storeName: "BillMaster Enterprise POS",
  gstNumber: "07AAAAA1111A1Z1",
  invoicePrefix: "BM-2026",
  gstEnabled: true
};

export interface StockMovement {
  id: string;
  date: string;
  productId: number | string;
  productName: string;
  sku: string;
  type: "Purchase" | "Sale" | "Transfer" | "Adjustment" | "Return";
  quantity: number;
  sourceWarehouse: string;
  destWarehouse: string;
  user: string;
  note: string;
}

const DEFAULT_MOVEMENTS: StockMovement[] = [];
const DEFAULT_SUPPLIERS: Supplier[] = [];
const DEFAULT_PURCHASE_ORDERS: PurchaseOrder[] = [];
const DEFAULT_GRNS: GoodsReceiptNote[] = [];
const DEFAULT_AUDIT_LOGS: AuditLog[] = [];
const DEFAULT_SUPPLIER_PAYMENTS: SupplierPayment[] = [];
const DEFAULT_SUPPLIER_LEDGER: SupplierLedgerEntry[] = [];
const DEFAULT_OVERRIDE_LOGS: CreditOverrideLog[] = [];
const DEFAULT_ROLE_PERMISSIONS: RolePermission[] = [];

const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  sessionTimeout: 30,
  passwordPolicy: "Medium",
  requireCapital: true,
  requireNumber: true,
  requireSpecial: false,
  twoFactorEnabled: false
};

const DEFAULT_ROLE_AUDIT_LOGS: RoleAuditLog[] = [];

export const store = {
  getProducts(): Product[] {
    if (typeof window === "undefined") return DEFAULT_PRODUCTS;
    const data = localStorage.getItem("bm_products");
    return data ? JSON.parse(data) : DEFAULT_PRODUCTS;
  },
  saveProducts(products: Product[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_products", JSON.stringify(products));
    }
  },
  getCustomers(): Customer[] {
    if (typeof window === "undefined") return DEFAULT_CUSTOMERS;
    const data = localStorage.getItem("bm_customers");
    return data ? JSON.parse(data) : DEFAULT_CUSTOMERS;
  },
  saveCustomers(customers: Customer[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_customers", JSON.stringify(customers));
    }
  },
  getInvoices(): Invoice[] {
    if (typeof window === "undefined") return DEFAULT_INVOICES;
    const data = localStorage.getItem("bm_invoices");
    return data ? JSON.parse(data) : DEFAULT_INVOICES;
  },
  saveInvoices(invoices: Invoice[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_invoices", JSON.stringify(invoices));
    }
  },
  getSettings() {
    if (typeof window === "undefined") return DEFAULT_SETTINGS;
    const data = localStorage.getItem("bm_settings");
    return data ? JSON.parse(data) : DEFAULT_SETTINGS;
  },
  saveSettings(settings: typeof DEFAULT_SETTINGS) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_settings", JSON.stringify(settings));
    }
  },
  getMovements(): StockMovement[] {
    if (typeof window === "undefined") return DEFAULT_MOVEMENTS;
    const data = localStorage.getItem("bm_movements");
    return data ? JSON.parse(data) : DEFAULT_MOVEMENTS;
  },
  saveMovements(movements: StockMovement[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_movements", JSON.stringify(movements));
    }
  },
  getPayments(): CustomerPayment[] {
    if (typeof window === "undefined") return DEFAULT_PAYMENTS;
    const data = localStorage.getItem("bm_payments");
    return data ? JSON.parse(data) : DEFAULT_PAYMENTS;
  },
  savePayments(payments: CustomerPayment[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_payments", JSON.stringify(payments));
    }
  },
  getLedger(): LedgerEntry[] {
    if (typeof window === "undefined") return DEFAULT_LEDGER;
    const data = localStorage.getItem("bm_ledger");
    return data ? JSON.parse(data) : DEFAULT_LEDGER;
  },
  saveLedger(ledger: LedgerEntry[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_ledger", JSON.stringify(ledger));
    }
  },
  getSuppliers(): Supplier[] {
    if (typeof window === "undefined") return DEFAULT_SUPPLIERS;
    const data = localStorage.getItem("bm_suppliers");
    return data ? JSON.parse(data) : DEFAULT_SUPPLIERS;
  },
  saveSuppliers(suppliers: Supplier[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_suppliers", JSON.stringify(suppliers));
    }
  },
  getPurchaseOrders(): PurchaseOrder[] {
    if (typeof window === "undefined") return DEFAULT_PURCHASE_ORDERS;
    const data = localStorage.getItem("bm_purchase_orders");
    return data ? JSON.parse(data) : DEFAULT_PURCHASE_ORDERS;
  },
  savePurchaseOrders(pos: PurchaseOrder[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_purchase_orders", JSON.stringify(pos));
    }
  },
  getSupplierPayments(): SupplierPayment[] {
    if (typeof window === "undefined") return DEFAULT_SUPPLIER_PAYMENTS;
    const data = localStorage.getItem("bm_supplier_payments");
    return data ? JSON.parse(data) : DEFAULT_SUPPLIER_PAYMENTS;
  },
  saveSupplierPayments(payments: SupplierPayment[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_supplier_payments", JSON.stringify(payments));
    }
  },
  getSupplierLedger(): SupplierLedgerEntry[] {
    if (typeof window === "undefined") return DEFAULT_SUPPLIER_LEDGER;
    const data = localStorage.getItem("bm_supplier_ledger");
    return data ? JSON.parse(data) : DEFAULT_SUPPLIER_LEDGER;
  },
  saveSupplierLedger(ledger: SupplierLedgerEntry[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_supplier_ledger", JSON.stringify(ledger));
    }
  },
  getCreditOverrideLogs(): CreditOverrideLog[] {
    if (typeof window === "undefined") return DEFAULT_OVERRIDE_LOGS;
    const data = localStorage.getItem("bm_override_logs");
    return data ? JSON.parse(data) : DEFAULT_OVERRIDE_LOGS;
  },
  saveCreditOverrideLogs(logs: CreditOverrideLog[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_override_logs", JSON.stringify(logs));
    }
  },
  getGRNs(): GoodsReceiptNote[] {
    if (typeof window === "undefined") return DEFAULT_GRNS;
    const data = localStorage.getItem("bm_grns");
    return data ? JSON.parse(data) : DEFAULT_GRNS;
  },
  saveGRNs(grns: GoodsReceiptNote[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_grns", JSON.stringify(grns));
    }
  },
  getAuditLogs(): AuditLog[] {
    if (typeof window === "undefined") return DEFAULT_AUDIT_LOGS;
    const data = localStorage.getItem("bm_audit_logs");
    return data ? JSON.parse(data) : DEFAULT_AUDIT_LOGS;
  },
  saveAuditLogs(logs: AuditLog[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_audit_logs", JSON.stringify(logs));
    }
  },
  getRolePermissions(): RolePermission[] {
    if (typeof window === "undefined") return DEFAULT_ROLE_PERMISSIONS;
    const data = localStorage.getItem("bm_role_permissions");
    return data ? JSON.parse(data) : DEFAULT_ROLE_PERMISSIONS;
  },
  saveRolePermissions(roles: RolePermission[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_role_permissions", JSON.stringify(roles));
    }
  },
  getSecuritySettings(): SecuritySettings {
    if (typeof window === "undefined") return DEFAULT_SECURITY_SETTINGS;
    const data = localStorage.getItem("bm_security_settings");
    return data ? JSON.parse(data) : DEFAULT_SECURITY_SETTINGS;
  },
  saveSecuritySettings(settings: SecuritySettings) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_security_settings", JSON.stringify(settings));
    }
  },
  getRoleAuditLogs(): RoleAuditLog[] {
    if (typeof window === "undefined") return DEFAULT_ROLE_AUDIT_LOGS;
    const data = localStorage.getItem("bm_role_audit_logs");
    return data ? JSON.parse(data) : DEFAULT_ROLE_AUDIT_LOGS;
  },
  saveRoleAuditLogs(logs: RoleAuditLog[]) {
    if (typeof window !== "undefined") {
      localStorage.setItem("bm_role_audit_logs", JSON.stringify(logs));
    }
  }
};

