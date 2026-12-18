/** Shapes shared by /api/dashboard and the dashboard page. A section is null when the user may not see it. */

export type ChartPeriod = "daily" | "weekly" | "monthly" | "custom";

export interface DashboardAccess {
  /** Whole-store sales figures. Without it, sales sections cover only the user's own bills. */
  storeWide: boolean;
  sales: boolean;
  profit: boolean;
  inventory: boolean;
  stockAlerts: boolean;
  purchases: boolean;
  customers: boolean;
  actions: {
    newBill: boolean;
    addProduct: boolean;
    addCustomer: boolean;
    newPurchaseOrder: boolean;
    receiveGoods: boolean;
    viewReports: boolean;
  };
}

export interface TrendPoint {
  label: string;
  revenue: number;
  bills: number;
  previous: number;
}

export interface NamedValue {
  name: string;
  value: number;
}

export interface DashboardAlert {
  tone: "bad" | "warn";
  text: string;
  action: string;
  href: string;
}

export interface DashboardData {
  userName: string;
  access: DashboardAccess;
  headline: {
    todayRevenue: number;
    todayBills: number;
    yesterdayRevenue: number;
    monthRevenue: number;
    monthBills: number;
    lastMonthSameDaysRevenue: number;
  } | null;
  profit: {
    /** null when it cannot be worked out reliably; `reason` then says why. */
    amount: number | null;
    marginPercent: number | null;
    reason: string;
  } | null;
  trend: { points: TrendPoint[]; revenue: number; bills: number; previousRevenue: number; previousLabel: string } | null;
  payments: { modes: NamedValue[]; oldCreditReceived: number; collected: number; onCredit: number; scope: string } | null;
  stock: { units: number; valueAtCost: number | null; lowCount: number; outCount: number; categories: NamedValue[]; fast: NamedValue[]; slow: NamedValue[] | null } | null;
  stockCounts: { lowCount: number; outCount: number } | null;
  receivables: { outstanding: number; overdueCount: number; overdueAmount: number; top: NamedValue[] } | null;
  customers: { total: number; newThisMonth: number; boughtThisMonth: number; boughtLastMonth: number; top: NamedValue[] } | null;
  purchases: {
    total: number;
    today: number;
    month: number;
    pendingOrders: number;
    pendingApproval: number;
    pendingReceipts: number;
    returnsThisMonth: number;
    supplierOutstanding: number;
    overdueCount: number;
    overdueAmount: number;
    topSuppliers: NamedValue[];
    recent: { id: string; number: string; date: string; supplier: string; total: number; status: string }[];
  } | null;
  alerts: DashboardAlert[];
}

export interface TransactionPage {
  rows: { id: string; invoiceNumber: string; date: string; customer: string; total: number; mode: string; status: "Paid" | "Due" | "Overdue" }[];
  page: number;
  pageSize: number;
  total: number;
}
