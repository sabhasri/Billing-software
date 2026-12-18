/**
 * Read-only figures for the dashboard. Every query is limited to one store, and a section is only
 * queried when the signed-in user's permissions allow it. Nothing here writes or changes accounting.
 */
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/permissions";
import { ProductEngine } from "@/lib/products/ProductEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import type {
  ChartPeriod,
  DashboardAccess,
  DashboardAlert,
  DashboardData,
  NamedValue,
  TransactionPage,
  TrendPoint,
} from "./types";

const DAY = 24 * 60 * 60 * 1000;
const num = (v: unknown) => Number(v || 0);
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const top = (map: Map<string, number>, n: number): NamedValue[] =>
  [...map.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value).slice(0, n);

export async function getAccess(roleName: string): Promise<DashboardAccess> {
  const [reports, billing, inventory, products, suppliers, purchases, customers, newBill, addProduct, addCustomer, newPO] =
    await Promise.all([
      hasPermission("reports.view"),
      hasPermission("billing.view"),
      hasPermission("inventory.view"),
      hasPermission("products.view"),
      hasPermission("suppliers.view"),
      hasPermission("purchases.view"),
      hasPermission("customers.view"),
      hasPermission("billing.create"),
      hasPermission("products.create"),
      hasPermission("customers.create"),
      hasPermission("purchases.create"),
    ]);

  return {
    storeWide: reports,
    sales: reports || billing,
    // Profit is limited to the Admin role.
    profit: roleName === "Admin",
    inventory,
    stockAlerts: inventory || products,
    purchases: suppliers || purchases,
    customers: reports && customers,
    actions: {
      newBill: billing || newBill,
      addProduct,
      addCustomer,
      newPurchaseOrder: newPO,
      receiveGoods: newPO,
      viewReports: reports,
    },
  };
}

// ── Chart buckets ───────────────────────────────────────────────────────────

interface Bucket {
  start: Date;
  end: Date; // exclusive
  label: string;
}

const dayLabel = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
const monthLabel = (d: Date) => d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

function monthBuckets(first: Date, count: number): Bucket[] {
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(first.getFullYear(), first.getMonth() + i, 1);
    return { start, end: new Date(start.getFullYear(), start.getMonth() + 1, 1), label: monthLabel(start) };
  });
}

/** Returns the buckets for the chosen period and the equally long period just before it. */
function buildBuckets(period: ChartPeriod, now: Date, from?: Date, to?: Date): { current: Bucket[]; previous: Bucket[]; previousLabel: string } {
  const today = startOfDay(now);
  const days = (first: Date, count: number, size: number): Bucket[] =>
    Array.from({ length: count }, (_, i) => {
      const start = addDays(first, i * size);
      return { start, end: addDays(start, size), label: dayLabel(start) };
    });

  if (period === "weekly") {
    const monday = addDays(today, -((today.getDay() + 6) % 7));
    const first = addDays(monday, -7 * 7);
    return { current: days(first, 8, 7), previous: days(addDays(first, -7 * 8), 8, 7), previousLabel: "previous 8 weeks" };
  }
  if (period === "monthly") {
    const first = new Date(today.getFullYear(), today.getMonth() - 5, 1);
    const before = new Date(first.getFullYear(), first.getMonth() - 6, 1);
    return { current: monthBuckets(first, 6), previous: monthBuckets(before, 6), previousLabel: "previous 6 months" };
  }

  let first = addDays(today, -13);
  let last = today;
  if (period === "custom" && from && to && from <= to) {
    first = startOfDay(from);
    last = startOfDay(to);
  }
  const span = Math.round((last.getTime() - first.getTime()) / DAY) + 1;
  if (span > 62) {
    // Long custom ranges are grouped by month, still limited to the chosen days.
    const count = (last.getFullYear() - first.getFullYear()) * 12 + last.getMonth() - first.getMonth() + 1;
    const clip = (list: Bucket[], lo: Date, hi: Date) =>
      list.map(b => ({ ...b, start: b.start < lo ? lo : b.start, end: b.end > hi ? hi : b.end }));
    const current = clip(monthBuckets(first, count), first, addDays(last, 1));
    const prevFirst = addDays(first, -span);
    const previous = current.map(b => ({ ...b, start: addDays(b.start, -span), end: addDays(b.end, -span) }));
    previous[0] = { ...previous[0], start: prevFirst };
    return { current, previous, previousLabel: `previous ${span} days` };
  }
  return { current: days(first, span, 1), previous: days(addDays(first, -span), span, 1), previousLabel: `previous ${span} days` };
}

// ── Main ────────────────────────────────────────────────────────────────────

export async function getDashboard(options: {
  storeId: string;
  userId: string;
  userName: string;
  access: DashboardAccess;
  period: ChartPeriod;
  from?: Date;
  to?: Date;
}): Promise<DashboardData> {
  const { storeId, userId, access, period } = options;
  const now = new Date();
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  // Same number of days into last month, never spilling into this month.
  const lastMonthCutoff = new Date(Math.min(new Date(today.getFullYear(), today.getMonth() - 1, today.getDate() + 1).getTime(), monthStart.getTime()));

  const data: DashboardData = {
    userName: options.userName,
    access,
    headline: null,
    profit: null,
    trend: null,
    payments: null,
    stock: null,
    stockCounts: null,
    receivables: null,
    customers: null,
    purchases: null,
    alerts: [],
  };

  // Users without whole-store access only ever see bills they raised themselves.
  const saleScope = { storeId, status: "Completed", ...(access.storeWide ? {} : { userId }) };

  if (access.sales) {
    const { current, previous, previousLabel } = buildBuckets(period, now, options.from, options.to);
    const earliest = new Date(Math.min(previous[0].start.getTime(), lastMonthStart.getTime()));
    const latest = new Date(Math.max(current[current.length - 1].end.getTime(), tomorrow.getTime()));
    const sales = await prisma.sale.findMany({
      where: { ...saleScope, date: { gte: earliest, lt: latest } },
      select: { id: true, date: true, total: true, paymentMode: true, payments: { select: { mode: true, amount: true } } },
    });

    const within = (start: Date, end: Date) => sales.filter(s => s.date >= start && s.date < end);
    const sum = (list: { total: unknown }[]) => list.reduce((a, s) => a + num(s.total), 0);

    const todaySales = within(today, tomorrow);
    const monthSales = within(monthStart, tomorrow);
    data.headline = {
      todayRevenue: sum(todaySales),
      todayBills: todaySales.length,
      yesterdayRevenue: sum(within(addDays(today, -1), today)),
      monthRevenue: sum(monthSales),
      monthBills: monthSales.length,
      lastMonthSameDaysRevenue: sum(within(lastMonthStart, lastMonthCutoff)),
    };

    const points: TrendPoint[] = current.map((b, i) => {
      const now_ = within(b.start, b.end);
      const before = previous[i] ? within(previous[i].start, previous[i].end) : [];
      return { label: b.label, revenue: sum(now_), bills: now_.length, previous: sum(before) };
    });
    data.trend = {
      points,
      revenue: points.reduce((a, p) => a + p.revenue, 0),
      bills: points.reduce((a, p) => a + p.bills, 0),
      previousRevenue: points.reduce((a, p) => a + p.previous, 0),
      previousLabel,
    };

    // Money actually received. A credit bill is not money received.
    const periodSales = access.storeWide ? monthSales : todaySales;
    const periodStart = access.storeWide ? monthStart : today;
    const modes = new Map<string, number>([["Cash", 0], ["UPI", 0], ["Card", 0]]);
    let onCredit = 0;
    for (const s of periodSales) {
      if (s.payments.length > 0) {
        for (const p of s.payments) modes.set(p.mode, (modes.get(p.mode) || 0) + num(p.amount));
      } else if (s.paymentMode === "Credit") {
        onCredit += num(s.total);
      } else {
        modes.set(s.paymentMode, (modes.get(s.paymentMode) || 0) + num(s.total));
      }
    }
    const oldCredit = access.storeWide
      ? num((await prisma.customerPayment.aggregate({ where: { storeId, paymentDate: { gte: periodStart, lt: tomorrow } }, _sum: { amount: true } }))._sum.amount)
      : 0;
    const modeList = [...modes.entries()].map(([name, value]) => ({ name, value }));
    data.payments = {
      modes: modeList,
      oldCreditReceived: oldCredit,
      collected: modeList.reduce((a, m) => a + m.value, 0) + oldCredit,
      onCredit,
      scope: access.storeWide ? "this month" : "my bills today",
    };
  }

  // Gross profit from the books: sales posted to revenue minus the cost-of-goods vouchers.
  if (access.profit) {
    const monthSales = await prisma.sale.findMany({
      where: { storeId, status: "Completed", date: { gte: monthStart, lt: tomorrow } },
      select: { id: true },
    });
    const ids = monthSales.map(s => s.id);
    const entries = ids.length
      ? await prisma.ledgerEntry.findMany({
          where: {
            storeId,
            status: "Posted",
            referenceId: { in: ids },
            accountCode: { in: [ACCOUNT_CODES.SALES_REVENUE, ACCOUNT_CODES.SALES_DISCOUNT_ALLOWED, ACCOUNT_CODES.PURCHASE_EXPENSE_COGS] },
          },
          select: { referenceId: true, accountCode: true, debit: true, credit: true },
        })
      : [];
    const costed = new Set(entries.filter(e => e.accountCode === ACCOUNT_CODES.PURCHASE_EXPENSE_COGS).map(e => e.referenceId));
    const missing = ids.filter(id => !costed.has(id)).length;

    if (ids.length === 0) {
      data.profit = { amount: null, marginPercent: null, reason: "No bills this month yet" };
    } else if (missing > 0) {
      data.profit = { amount: null, marginPercent: null, reason: `${missing} of ${ids.length} bills have no cost recorded` };
    } else {
      let revenue = 0;
      let cost = 0;
      for (const e of entries) {
        if (e.accountCode === ACCOUNT_CODES.PURCHASE_EXPENSE_COGS) cost += num(e.debit) - num(e.credit);
        else revenue += num(e.credit) - num(e.debit);
      }
      data.profit = {
        amount: revenue - cost,
        marginPercent: revenue > 0 ? ((revenue - cost) / revenue) * 100 : null,
        reason: "From books, before returns and expenses",
      };
    }
  }

  if (access.stockAlerts || access.inventory) {
    const stats = await ProductEngine.getDashboardStats(storeId);
    data.stockCounts = { lowCount: stats.lowStockCount, outCount: stats.outOfStockCount };

    if (access.inventory) {
      const since = addDays(today, -30);
      const [products, soldItems, firstSale] = await Promise.all([
        prisma.product.findMany({
          where: { storeId, status: { not: "Deleted" } },
          select: {
            id: true,
            name: true,
            status: true,
            purchasePrice: true,
            inventory: { select: { currentStock: true } },
            inventoryBatches: {
              where: { isRecalled: false, quantityAvailable: { gt: 0 }, status: { notIn: ["Recalled", "Expired", "Disposed"] } },
              select: { quantityAvailable: true },
            },
          },
        }),
        prisma.saleItem.findMany({
          where: { sale: { storeId, status: "Completed", date: { gte: since } } },
          select: { productId: true, quantity: true },
        }),
        prisma.sale.findFirst({ where: { storeId }, orderBy: { date: "asc" }, select: { date: true } }),
      ]);

      const sold = new Map<string, number>();
      for (const i of soldItems) sold.set(i.productId, (sold.get(i.productId) || 0) + i.quantity);

      // Same stock definition as ProductEngine, so the totals agree with the other screens.
      const withStock = products.map(p => ({
        ...p,
        stock: Math.max(
          p.inventoryBatches.reduce((a, b) => a + b.quantityAvailable, 0),
          p.inventory.reduce((a, i) => a + i.currentStock, 0)
        ),
      }));
      const missingCost = withStock.some(p => p.stock > 0 && num(p.purchasePrice) <= 0);

      data.stock = {
        units: withStock.reduce((a, p) => a + p.stock, 0),
        valueAtCost: missingCost ? null : withStock.reduce((a, p) => a + p.stock * num(p.purchasePrice), 0),
        lowCount: stats.lowStockCount,
        outCount: stats.outOfStockCount,
        categories: stats.categoryStats.map(c => ({ name: c.name, value: c.qty })).sort((a, b) => b.value - a.value).slice(0, 5),
        fast: withStock
          .filter(p => sold.has(p.id))
          .map(p => ({ name: p.name, value: sold.get(p.id)! }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 3),
        // "No sale in 30 days" only means something once there are 30 days of history.
        slow:
          firstSale && firstSale.date <= since
            ? withStock
                .filter(p => p.status === "Active" && p.stock > 0 && !sold.has(p.id))
                .map(p => ({ name: p.name, value: p.stock }))
                .sort((a, b) => b.value - a.value)
                .slice(0, 3)
            : null,
      };
    }
  }

  if (access.customers) {
    const [customers, overdue, sales] = await Promise.all([
      prisma.customer.findMany({ where: { storeId }, select: { id: true, name: true, status: true, outstandingCredit: true, createdAt: true } }),
      prisma.customerReceivable.findMany({
        where: { storeId, amountOutstanding: { gt: 0 }, dueDate: { lt: today }, status: { notIn: ["Paid", "Cancelled", "Written Off"] } },
        select: { amountOutstanding: true },
      }),
      prisma.sale.findMany({
        where: { storeId, status: "Completed", customerId: { not: null } },
        select: { customerId: true, total: true, date: true },
      }),
    ]);
    const names = new Map(customers.map(c => [c.id, c.name]));
    const active = customers.filter(c => c.status === "Active");

    // Keyed by customer id so two customers with the same name are not merged.
    const spend = new Map<string, number>();
    for (const s of sales) spend.set(s.customerId!, (spend.get(s.customerId!) || 0) + num(s.total));
    const bought = (start: Date, end: Date) => new Set(sales.filter(s => s.date >= start && s.date < end).map(s => s.customerId)).size;

    data.receivables = {
      outstanding: active.reduce((a, c) => a + num(c.outstandingCredit), 0),
      overdueCount: overdue.length,
      overdueAmount: overdue.reduce((a, r) => a + num(r.amountOutstanding), 0),
      top: active
        .filter(c => num(c.outstandingCredit) > 0)
        .map(c => ({ name: c.name, value: num(c.outstandingCredit) }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 3),
    };
    data.customers = {
      total: active.length,
      newThisMonth: customers.filter(c => c.createdAt >= monthStart).length,
      boughtThisMonth: bought(monthStart, tomorrow),
      boughtLastMonth: bought(lastMonthStart, monthStart),
      top: top(spend, 4).map(t => ({ name: names.get(t.name) || "Unknown", value: t.value })),
    };
  }

  if (access.purchases) {
    // "Purchases" is order value excluding cancelled orders, the same definition the Suppliers page uses.
    const [orders, grnPending, returns, suppliers, overdue] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where: { storeId },
        orderBy: { orderDate: "desc" },
        select: { id: true, poNumber: true, orderDate: true, total: true, status: true, supplier: { select: { name: true } } },
      }),
      prisma.goodsReceiptNote.count({ where: { storeId, status: "Pending" } }),
      prisma.purchaseReturn.count({ where: { storeId, returnDate: { gte: monthStart }, status: { not: "Cancelled" } } }),
      prisma.supplier.findMany({ where: { storeId }, select: { name: true, outstandingPayable: true } }),
      prisma.supplierPayable.findMany({
        where: { storeId, amountOutstanding: { gt: 0 }, dueDate: { lt: today }, status: { notIn: ["Paid", "Cancelled"] } },
        select: { amountOutstanding: true },
      }),
    ]);
    const live = orders.filter(o => !["Cancelled", "Rejected"].includes(o.status));
    const value = (list: typeof orders) => list.reduce((a, o) => a + num(o.total), 0);
    const awaiting = live.filter(o => ["Approved", "Sent", "Partially Received"].includes(o.status)).length;

    data.purchases = {
      total: value(live),
      today: value(live.filter(o => o.orderDate >= today && o.orderDate < tomorrow)),
      month: value(live.filter(o => o.orderDate >= monthStart && o.orderDate < tomorrow)),
      pendingOrders: live.filter(o => !["Completed", "Received", "Closed"].includes(o.status)).length,
      pendingApproval: live.filter(o => o.status === "Pending Approval").length,
      pendingReceipts: awaiting + grnPending,
      returnsThisMonth: returns,
      supplierOutstanding: suppliers.reduce((a, s) => a + num(s.outstandingPayable), 0),
      overdueCount: overdue.length,
      overdueAmount: overdue.reduce((a, p) => a + num(p.amountOutstanding), 0),
      topSuppliers: suppliers
        .filter(s => num(s.outstandingPayable) > 0)
        .map(s => ({ name: s.name, value: num(s.outstandingPayable) }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 3),
      recent: orders.slice(0, 5).map(o => ({
        id: o.id,
        number: o.poNumber,
        date: o.orderDate.toISOString(),
        supplier: o.supplier?.name || "—",
        total: num(o.total),
        status: o.status,
      })),
    };
  }

  data.alerts = buildAlerts(data);
  return data;
}

function buildAlerts(d: DashboardData): DashboardAlert[] {
  const alerts: DashboardAlert[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const stockHref = d.access.inventory ? "/inventory/alerts" : "/products";
  const money = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

  if (d.stockCounts?.outCount) alerts.push({ tone: "bad", text: plural(d.stockCounts.outCount, "product is out of stock", "products are out of stock"), action: "Restock", href: stockHref });
  if (d.stockCounts?.lowCount) alerts.push({ tone: "warn", text: plural(d.stockCounts.lowCount, "product is low on stock", "products are low on stock"), action: "View", href: stockHref });
  if (d.receivables?.overdueCount) alerts.push({ tone: "bad", text: `${plural(d.receivables.overdueCount, "customer bill is overdue", "customer bills are overdue")} · ${money(d.receivables.overdueAmount)}`, action: "Collect", href: "/customers" });
  if (d.purchases?.overdueCount) alerts.push({ tone: "bad", text: `${plural(d.purchases.overdueCount, "supplier bill is overdue", "supplier bills are overdue")} · ${money(d.purchases.overdueAmount)}`, action: "Pay", href: "/purchases/accounts-payable" });
  if (d.purchases?.pendingApproval) alerts.push({ tone: "warn", text: plural(d.purchases.pendingApproval, "purchase order needs approval", "purchase orders need approval"), action: "Review", href: "/purchases/approvals" });
  if (d.purchases?.pendingReceipts) alerts.push({ tone: "warn", text: plural(d.purchases.pendingReceipts, "goods receipt is pending", "goods receipts are pending"), action: "Receive", href: "/purchases/grn" });
  return alerts;
}

// ── Recent invoices (search, date filter, pages) ────────────────────────────

export async function getTransactions(options: {
  storeId: string;
  userId: string;
  storeWide: boolean;
  query: string;
  days: number; // 0 = all dates
  page: number;
}): Promise<TransactionPage> {
  const pageSize = 6;
  const q = options.query.trim();
  const where = {
    storeId: options.storeId,
    ...(options.storeWide ? {} : { userId: options.userId }),
    ...(options.days > 0 ? { date: { gte: addDays(startOfDay(new Date()), -(options.days - 1)) } } : {}),
    ...(q
      ? {
          OR: [
            { invoiceNumber: { contains: q, mode: "insensitive" as const } },
            { customerNameFallback: { contains: q, mode: "insensitive" as const } },
            { customer: { name: { contains: q, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const total = await prisma.sale.count({ where });
  const page = Math.min(Math.max(1, options.page), Math.max(1, Math.ceil(total / pageSize)));
  const sales = await prisma.sale.findMany({
    where,
    orderBy: { date: "desc" },
    skip: (page - 1) * pageSize,
    take: pageSize,
    select: {
      id: true,
      invoiceNumber: true,
      date: true,
      total: true,
      paymentMode: true,
      customerNameFallback: true,
      customer: { select: { name: true } },
      customerReceivable: { select: { amountOutstanding: true, dueDate: true } },
    },
  });
  const today = startOfDay(new Date());

  return {
    page,
    pageSize,
    total,
    rows: sales.map(s => {
      const due = s.customerReceivable;
      const status: "Paid" | "Due" | "Overdue" =
        due ? (num(due.amountOutstanding) <= 0 ? "Paid" : due.dueDate < today ? "Overdue" : "Due") : s.paymentMode === "Credit" ? "Due" : "Paid";
      return {
        id: s.id,
        invoiceNumber: s.invoiceNumber,
        date: s.date.toISOString(),
        customer: s.customer?.name || s.customerNameFallback || "Walk-in Customer",
        total: num(s.total),
        mode: s.paymentMode,
        status,
      };
    }),
  };
}
