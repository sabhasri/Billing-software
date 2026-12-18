"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Box,
  Calendar,
  CheckSquare,
  Layers,
  List,
  PackagePlus,
  RefreshCw,
  ShoppingCart,
  Tag,
  Users,
  X,
  Zap,
} from "lucide-react";
import SidebarLayout from "@/components/SidebarLayout";
import RecentInvoices from "@/components/dashboard/RecentInvoices";
import { Bars, Card, Chip, Line, Minis, TrendChart, money } from "@/components/dashboard/parts";
import { CategoryDonut, SalesOverviewChart, Sparkline } from "@/components/dashboard/charts";
import { useJson } from "@/components/dashboard/useJson";
import styles from "@/components/dashboard/cinematic.module.css";
import type { ChartPeriod, DashboardData, TransactionPage } from "@/lib/dashboard/types";

type RangeKey = "today" | "7" | "30" | "month" | "custom";

const PERIODS: { key: ChartPeriod; label: string }[] = [
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "custom", label: "Custom" },
];

/** yyyy-mm-dd in local time. */
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayFrom = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

function rangeDates(range: RangeKey, customFrom: string, customTo: string) {
  const today = new Date();
  const start =
    range === "today" ? today
    : range === "7" ? addDays(today, -6)
    : range === "30" ? addDays(today, -29)
    : range === "month" ? new Date(today.getFullYear(), today.getMonth(), 1)
    : dayFrom(customFrom);
  const end = range === "custom" ? dayFrom(customTo) : today;
  const days = Math.round((dayFrom(isoDay(end)).getTime() - dayFrom(isoDay(start)).getTime()) / 86400000) + 1;
  return {
    from: isoDay(start),
    to: isoDay(end),
    previousFrom: isoDay(addDays(start, -days)),
    previousTo: isoDay(addDays(start, -1)),
  };
}

const dashboardUrl = (from: string, to: string) => `/api/dashboard?period=custom&from=${from}&to=${to}`;

/** Change against the earlier period; says so plainly when there is nothing to compare with. */
function changeTag(now: number | undefined, before: number | undefined) {
  if (now === undefined || before === undefined) return { text: "…", tone: "" };
  if (before <= 0) return { text: "No earlier sales", tone: "" };
  const percent = ((now - before) / before) * 100;
  const size = Math.abs(percent) > 999 ? ">999" : Math.abs(percent).toFixed(1);
  return { text: `${percent >= 0 ? "↑" : "↓"} ${size}%`, tone: percent >= 0 ? styles.tagUp : styles.tagDown };
}

export default function Home() {
  const [refreshKey, setRefreshKey] = useState(0);
  const [period, setPeriod] = useState<ChartPeriod>("monthly");
  const [from, setFrom] = useState(() => isoDay(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [to, setTo] = useState(() => isoDay(new Date()));
  const [range, setRange] = useState<RangeKey>("30");
  const [rangeFrom, setRangeFrom] = useState(() => isoDay(addDays(new Date(), -29)));
  const [rangeTo, setRangeTo] = useState(() => isoDay(new Date()));
  const [showSales, setShowSales] = useState(true);
  const [showPurchases, setShowPurchases] = useState(true);
  const [greeting, setGreeting] = useState("Welcome");
  const invoicesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening");
  }, []);

  // The main figures: permissions, the chart for the chosen period, and the detail sections.
  const mainParams = new URLSearchParams({ period });
  if (period === "custom") {
    mainParams.set("from", from);
    mainParams.set("to", to);
  }
  const main = useJson<DashboardData>(`/api/dashboard?${mainParams}`, refreshKey);
  // Changing the chart period must not blank the page while the new figures load.
  const [data, setData] = useState<DashboardData | null>(null);
  useEffect(() => {
    if (main.data) setData(main.data);
  }, [main.data]);

  const access = data?.access;
  const dates = rangeDates(range, rangeFrom, rangeTo);

  // Each extra source is read only when this user is allowed to see the section it feeds.
  const current = useJson<DashboardData>(access?.sales ? dashboardUrl(dates.from, dates.to) : null, refreshKey);
  const previous = useJson<DashboardData>(access?.sales ? dashboardUrl(dates.previousFrom, dates.previousTo) : null, refreshKey);
  const report = useJson<{ categoryBreakdown: { name: string; revenue: number }[] }>(
    access?.storeWide
      ? `/api/reports?period=custom&from=${dayFrom(dates.from).toISOString()}&to=${new Date(dayFrom(dates.to).setHours(12)).toISOString()}`
      : null,
    refreshKey
  );
  // Only the monthly invoice totals are used from this address; its other figures are placeholders.
  const bought = useJson<{ data: { monthlyPurchaseTrend: { month: string; amount: number }[] } }>(
    access?.purchases && access?.sales && period === "monthly" ? "/api/purchase-analytics/charts?range=year" : null,
    refreshKey
  );
  const products = useJson<{ id: string; name: string; sku: string; imageUrl: string; currentStock: number; availableStock: number; minStock: number }[]>(
    access?.stockAlerts ? "/api/products?limit=100000" : null,
    refreshKey
  );
  const recent = useJson<TransactionPage>(access?.sales ? "/api/dashboard?section=transactions&q=&days=0&page=1" : null, refreshKey);

  const busy = [main, current, previous, report, bought, products, recent].some(s => s.loading);
  const refresh = () => setRefreshKey(k => k + 1);

  if (!data || !access) {
    return (
      <SidebarLayout>
        <div className="p-8 text-center text-sm text-slate-500">
          {main.error ? (
            <>
              <p className="text-rose-700 font-semibold mb-2">{main.error}</p>
              <button onClick={refresh} className="font-bold text-brand">Try again</button>
            </>
          ) : (
            "Loading dashboard…"
          )}
        </div>
      </SidebarLayout>
    );
  }

  const { headline, profit, trend, payments, stock, stockCounts, receivables, customers, purchases, alerts } = data;
  const own = !access.storeWide;
  const rangeTrend = current.data?.trend;
  const previousTrend = previous.data?.trend;

  // ── KPI cards ──
  const kpis: { label: string; value: React.ReactNode; tag: { text: string; tone: string }; icon: React.ElementType; wave?: { values: number[]; color: string; id: string } }[] = [];
  if (access.sales) {
    kpis.push({
      label: own ? "My Sales" : "Total Sales",
      value: rangeTrend ? money(rangeTrend.revenue) : "…",
      tag: changeTag(rangeTrend?.revenue, previousTrend?.revenue),
      icon: ShoppingCart,
      wave: rangeTrend ? { values: rangeTrend.points.map(p => p.revenue), color: "#8B5CF6", id: "waveSales" } : undefined,
    });
  }
  if (purchases) {
    kpis.push({ label: "Purchase (this month)", value: money(purchases.month), tag: { text: "This month", tone: "" }, icon: Box });
  }
  if (access.sales) {
    kpis.push({
      label: own ? "My Orders" : "Total Orders",
      value: rangeTrend ? rangeTrend.bills.toLocaleString("en-IN") : "…",
      tag: changeTag(rangeTrend?.bills, previousTrend?.bills),
      icon: Layers,
      wave: rangeTrend ? { values: rangeTrend.points.map(p => p.bills), color: "#2FC58B", id: "waveOrders" } : undefined,
    });
  }
  if (customers) {
    kpis.push({
      label: "Total Customers",
      value: customers.total.toLocaleString("en-IN"),
      tag: { text: `+${customers.newThisMonth} this month`, tone: customers.newThisMonth > 0 ? styles.tagUp : "" },
      icon: Users,
    });
  }

  // ── Purchase line for the monthly chart: the charts address covers the current calendar year only ──
  let purchaseSeries: (number | null)[] | null = null;
  const boughtMonths = bought.data?.data?.monthlyPurchaseTrend;
  if (period === "monthly" && trend && boughtMonths) {
    const now = new Date();
    purchaseSeries = trend.points.map((_, i) => {
      const month = new Date(now.getFullYear(), now.getMonth() - (trend.points.length - 1) + i, 1);
      return month.getFullYear() === now.getFullYear() ? boughtMonths[month.getMonth()]?.amount ?? 0 : null;
    });
  }

  // ── Stock ──
  const lowList = (products.data ?? [])
    .filter(p => p.availableStock <= 0 || p.currentStock <= p.minStock)
    .sort((a, b) => a.availableStock - b.availableStock || a.currentStock - b.currentStock)
    .slice(0, 5);
  const totalProducts = products.data?.length;
  const stockHref = access.inventory ? "/inventory/alerts" : "/products";

  // ── Quick actions ──
  const quickActions = [
    access.actions.newBill && { href: "/pos", label: "POS Billing", icon: ShoppingCart },
    access.actions.addProduct && { href: "/products", label: "Add Product", icon: PackagePlus },
    access.actions.newPurchaseOrder && { href: "/purchases/orders", label: "Create Purchase", icon: Box },
    access.actions.addCustomer && { href: "/customers", label: "Add Customer", icon: Users },
    access.inventory && { href: "/inventory/adjustments", label: "Stock Adjustment", icon: ArrowLeftRight },
    access.actions.viewReports && { href: "/reports", label: "View Reports", icon: BarChart3 },
  ].filter(Boolean) as { href: string; label: string; icon: React.ElementType }[];

  // Panels this user can see decide how each row is divided.
  const chartColumns = [access.sales && "2.15fr", access.storeWide && "1.3fr", quickActions.length > 0 && "1.1fr"].filter(Boolean);
  const tableColumns = [access.sales && "2.15fr", access.stockAlerts && "1.45fr", access.stockAlerts && "0.95fr"].filter(Boolean);
  const template = (columns: unknown[]) => ({ "--template": columns.map(c => `minmax(0, ${c})`).join(" ") }) as React.CSSProperties;

  // ── Figures that were on the earlier dashboard ──
  const average = (revenue: number, bills: number) => (bills ? money(revenue / bills) : "—");
  const compare = (now: number, before: number, label: string) =>
    before <= 0 ? `No sales ${label} to compare` : `${now >= before ? "▲" : "▼"} ${Math.abs(((now - before) / before) * 100).toFixed(1)}% vs ${label}`;
  const figures: { label: string; value: React.ReactNode; note: React.ReactNode }[] = [];
  if (headline) {
    figures.push({
      label: own ? "My sales today" : "Today's sales",
      value: money(headline.todayRevenue),
      note: `${compare(headline.todayRevenue, headline.yesterdayRevenue, "yesterday")} · ${headline.todayBills} bills`,
    });
    if (own) {
      figures.push({ label: "My average bill today", value: average(headline.todayRevenue, headline.todayBills), note: `${headline.todayBills} bills today` });
      figures.push({ label: "My sales this month", value: money(headline.monthRevenue), note: `${headline.monthBills} bills` });
    } else {
      figures.push({ label: "This month", value: money(headline.monthRevenue), note: compare(headline.monthRevenue, headline.lastMonthSameDaysRevenue, "same days last month") });
      if (profit) {
        figures.push({
          label: "Gross profit (month)",
          value: profit.amount === null ? "Not available" : money(profit.amount),
          note: profit.amount === null || profit.marginPercent === null ? profit.reason : `Margin ${profit.marginPercent.toFixed(1)}% · ${profit.reason}`,
        });
      }
      figures.push({ label: "Bills this month", value: headline.monthBills, note: `Average ${average(headline.monthRevenue, headline.monthBills)}` });
    }
  }
  if (!own && stockCounts) {
    figures.push({ label: "Stock to reorder", value: stockCounts.lowCount + stockCounts.outCount, note: `${stockCounts.outCount} out of stock` });
  }

  const dateField = "border border-line rounded-lg px-2 py-1 text-[11px] bg-white";
  const openLink = "text-[11px] font-bold text-brand";

  return (
    <SidebarLayout>
      <div className={styles.root}>

        {/* ── Welcome banner ── */}
        <section className={styles.hero}>
          <svg className={styles.heroWaves} viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 78C150 40 260 100 420 70S700 20 850 52 1080 96 1200 40V120H0z" fill="#fff" opacity=".10" />
            <path d="M0 100C200 60 330 118 520 90S820 50 960 84s170 20 240-4V120H0z" fill="#fff" opacity=".14" />
          </svg>
          <div className={styles.heroText}>
            <h1>{greeting}, {data.userName} <span aria-hidden="true">👋</span></h1>
            <p>Here&apos;s what&apos;s happening in your store today.</p>
          </div>
          <div className={styles.tools}>
            {range === "custom" && (
              <span className={styles.pill}>
                <input type="date" aria-label="Range from" value={rangeFrom} max={rangeTo} onChange={e => e.target.value && setRangeFrom(e.target.value)} />
                →
                <input type="date" aria-label="Range to" value={rangeTo} min={rangeFrom} onChange={e => e.target.value && setRangeTo(e.target.value)} />
              </span>
            )}
            <label className={styles.pill}>
              <Calendar size={13} aria-hidden="true" />
              <select aria-label="Date range" value={range} onChange={e => setRange(e.target.value as RangeKey)}>
                <option value="today">Today</option>
                <option value="7">Last 7 Days</option>
                <option value="30">Last 30 Days</option>
                <option value="month">This Month</option>
                <option value="custom">Custom</option>
              </select>
            </label>
            <button onClick={refresh} aria-label="Refresh" title="Refresh" className={`${styles.pill} ${styles.pillSquare} ${busy ? styles.spinning : ""}`}>
              <RefreshCw size={13} />
            </button>
          </div>
          {main.error && <p className={styles.heroNote} role="alert">{main.error}</p>}
        </section>

        {/* ── KPI cards ── */}
        {kpis.length > 0 && (
          <div className={styles.kpis}>
            {kpis.map(({ label, value, tag, icon: Icon, wave }) => (
              <div key={label} className={`${styles.card} ${styles.kpi}`}>
                <div className={styles.kpiRow}>
                  <span className={styles.kpiIcon}><Icon size={18} strokeWidth={1.8} /></span>
                  <span>
                    <small className={styles.kpiLabel}>{label}</small>
                    <b className={styles.kpiValue}>{value}</b>
                  </span>
                  <span className={`${styles.tag} ${tag.tone}`}>{tag.text}</span>
                </div>
                {wave && <Sparkline {...wave} />}
              </div>
            ))}
          </div>
        )}

        {/* ── Sales overview, categories, quick actions ── */}
        {chartColumns.length > 0 && (
          <div className={`${styles.grid} ${styles.rowCharts}`} style={template(chartColumns)}>
            {access.sales && (
              <section className={`${styles.card} ${styles.panel}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}><BarChart3 size={16} />Sales Overview</h2>
                  <div className={styles.legend}>
                    <button aria-pressed={showSales} onClick={() => setShowSales(v => !v)}>
                      <i className={styles.dot} style={{ background: "#5636E8" }} />Sales
                    </button>
                    {purchaseSeries && (
                      <button aria-pressed={showPurchases} onClick={() => setShowPurchases(v => !v)}>
                        <i className={styles.dot} style={{ background: "#38A8F5" }} />Invoiced purchases
                      </button>
                    )}
                  </div>
                  <div className={styles.segment}>
                    {PERIODS.slice(0, 3).map(p => (
                      <button key={p.key} aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>
                    ))}
                  </div>
                </div>
                {!trend || !main.data ? (
                  <p className={styles.empty}>{main.error || "Loading…"}</p>
                ) : trend.points.every(p => p.revenue === 0) && !purchaseSeries?.some(v => v) ? (
                  <p className={styles.empty}>No sales in this period.</p>
                ) : (
                  <SalesOverviewChart points={trend.points} purchases={purchaseSeries} showSales={showSales} showPurchases={showPurchases} />
                )}
              </section>
            )}
            {access.storeWide && (
              <section className={`${styles.card} ${styles.panel}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}><Tag size={16} />Sales by Category</h2>
                </div>
                {report.data ? (
                  <CategoryDonut items={report.data.categoryBreakdown.map(c => ({ name: c.name, value: c.revenue }))} />
                ) : (
                  <p className={styles.empty}>{report.error || "Loading…"}</p>
                )}
              </section>
            )}
            {quickActions.length > 0 && (
              <section className={`${styles.card} ${styles.panel}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}><Zap size={16} />Quick Actions</h2>
                </div>
                <div className={styles.actions}>
                  {quickActions.map(({ href, label, icon: Icon }) => (
                    <Link key={label} href={href} className={styles.action}>
                      <Icon size={18} strokeWidth={1.8} />
                      {label}
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* ── Transactions, low stock, inventory summary ── */}
        {tableColumns.length > 0 && (
          <div className={`${styles.grid} ${styles.rowCharts}`} style={template(tableColumns)}>
            {access.sales && (
              <section className={`${styles.card} ${styles.panel}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}><List size={16} />Recent Transactions</h2>
                  <button className={styles.link} onClick={() => invoicesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
                    View All →
                  </button>
                </div>
                {!recent.data ? (
                  <p className={styles.empty}>{recent.error || "Loading…"}</p>
                ) : recent.data.rows.length === 0 ? (
                  <p className={styles.empty}>No invoices yet.</p>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead>
                        <tr><th className={styles.optional}>#</th><th>Invoice No</th><th>Customer</th><th>Amount</th><th>Payment</th><th>Date &amp; Time</th></tr>
                      </thead>
                      <tbody>
                        {recent.data.rows.slice(0, 5).map((r, i) => (
                          <tr key={r.id}>
                            <td className={styles.optional}>{i + 1}</td>
                            <td><Link href={`/receipts/${r.id}`} target="_blank" className={styles.invoice} title="View receipt">{r.invoiceNumber}</Link></td>
                            <td title={r.customer}>{r.customer}</td>
                            <td><b>{money(r.total)}</b></td>
                            <td>
                              <span className={`${styles.badge} ${r.mode === "Cash" ? styles.badgeCash : r.mode === "UPI" ? styles.badgeUpi : ""}`}>{r.mode}</span>
                            </td>
                            <td>{new Date(r.date).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true })}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
            {access.stockAlerts && (
              <section className={`${styles.card} ${styles.panel}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}><AlertTriangle size={16} />Low Stock Alerts</h2>
                  <Link href={stockHref} className={styles.link}>View All →</Link>
                </div>
                {!products.data ? (
                  <p className={styles.empty}>{products.error || "Loading…"}</p>
                ) : lowList.length === 0 ? (
                  <p className={styles.empty}>All products have enough stock.</p>
                ) : (
                  <div className={styles.tableWrap}>
                    <table className={styles.table}>
                      <thead><tr><th>Product</th><th>SKU</th><th>Stock</th></tr></thead>
                      <tbody>
                        {lowList.map(p => (
                          <tr key={p.id}>
                            <td title={p.name}>
                              <span className={styles.thumb}>
                                {p.imageUrl ? <img src={p.imageUrl} alt="" /> : <Box size={12} />}
                              </span>
                              {p.name}
                            </td>
                            <td className={styles.sku} title={p.sku}>{p.sku}</td>
                            <td>
                              <span className={`${styles.badge} ${p.availableStock <= 0 ? styles.badgeOut : styles.badgeLow}`}>
                                {p.availableStock <= 0 ? "Out" : p.currentStock}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
            {access.stockAlerts && (
              <section className={`${styles.card} ${styles.panel}`}>
                <div className={styles.panelHead}>
                  <h2 className={styles.panelTitle}><Layers size={16} />Inventory Summary</h2>
                </div>
                {totalProducts === undefined || !stockCounts ? (
                  <p className={styles.empty}>{products.error || "Loading…"}</p>
                ) : (
                  <>
                    {[
                      { label: "In Stock", value: Math.max(0, totalProducts - stockCounts.lowCount - stockCounts.outCount), icon: CheckSquare, bg: "#E5F7EF", fg: "#16A779" },
                      { label: "Low Stock", value: stockCounts.lowCount, icon: AlertTriangle, bg: "#FEF2DC", fg: "#D98A12" },
                      { label: "Out of Stock", value: stockCounts.outCount, icon: X, bg: "#FDE8ED", fg: "#E54865" },
                    ].map(({ label, value, icon: Icon, bg, fg }) => (
                      <div key={label} className={styles.summaryRow}>
                        <span className={styles.summaryIcon} style={{ background: bg, color: fg }}><Icon size={13} /></span>
                        {label}
                        <b>{value.toLocaleString("en-IN")}</b>
                      </div>
                    ))}
                    <div className={styles.summaryTotal}>
                      Total Products
                      <b>{totalProducts.toLocaleString("en-IN")}</b>
                    </div>
                  </>
                )}
              </section>
            )}
          </div>
        )}

        {/* ── Everything else from the earlier dashboard ── */}
        <h2 className={styles.sectionTitle}>
          More business details
          <span>Welcome back, {data.userName} · {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}</span>
        </h2>
        <div className={styles.details}>
          {figures.length > 0 && (
            <div className={styles.figures}>
              {figures.map(f => (
                <div key={f.label} className={`${styles.card} ${styles.figure}`}>
                  <small>{f.label}</small>
                  <b>{f.value}</b>
                  <em>{f.note}</em>
                </div>
              ))}
            </div>
          )}

          {(receivables || purchases) && (
            <div className={`grid grid-cols-1 gap-2.5 ${receivables && purchases ? "lg:grid-cols-2" : ""}`}>
              {receivables && (
                <Card title="Money to collect from customers" action={<Link href="/customers" className={openLink}>Open</Link>}>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <span className="text-xl font-extrabold text-slate-900">{money(receivables.outstanding)}</span>
                    {receivables.overdueCount > 0 ? <Chip tone="bad">{money(receivables.overdueAmount)} overdue</Chip> : <Chip tone="good">Nothing overdue</Chip>}
                  </div>
                  <Bars items={receivables.top} empty="No customer owes you money." />
                </Card>
              )}
              {purchases && (
                <Card title="Money to pay suppliers" action={<Link href="/purchases/accounts-payable" className={openLink}>Open</Link>}>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <span className="text-xl font-extrabold text-slate-900">{money(purchases.supplierOutstanding)}</span>
                    {purchases.overdueCount > 0 ? <Chip tone="bad">{purchases.overdueCount} bills overdue</Chip> : <Chip tone="good">Nothing overdue</Chip>}
                  </div>
                  <Bars items={purchases.topSuppliers} empty="You owe no supplier money." />
                </Card>
              )}
            </div>
          )}

          <Card title="What needs your attention">
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">Nothing needs attention right now.</p>
            ) : (
              alerts.map(a => (
                <Line
                  key={a.text}
                  left={<><Chip tone={a.tone}>!</Chip> <span className="ml-1">{a.text}</span></>}
                  right={<Link href={a.href} className="font-bold text-brand">{a.action}</Link>}
                />
              ))
            )}
          </Card>

          {(trend || payments) && (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] gap-2.5">
              {trend && (
                <Card
                  title={own ? "My sales performance" : "Sales performance"}
                  action={
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex bg-white border border-line rounded-lg p-0.5">
                        {PERIODS.map(p => (
                          <button
                            key={p.key}
                            onClick={() => setPeriod(p.key)}
                            aria-pressed={period === p.key}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${period === p.key ? "bg-brand text-white" : "text-slate-500"}`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </span>
                      {period === "custom" && (
                        <span className="flex items-center gap-1 text-[11px]">
                          <input type="date" aria-label="From date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} className={dateField} />
                          →
                          <input type="date" aria-label="To date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} className={dateField} />
                        </span>
                      )}
                    </div>
                  }
                >
                  <Minis
                    items={[
                      ["Revenue", money(trend.revenue)],
                      ["Transactions", trend.bills],
                      ["Average invoice", average(trend.revenue, trend.bills)],
                      [
                        `Vs ${trend.previousLabel}`,
                        trend.previousRevenue > 0 ? (
                          <span className={trend.revenue >= trend.previousRevenue ? "text-emerald-700" : "text-rose-700"}>
                            {trend.revenue >= trend.previousRevenue ? "▲" : "▼"} {Math.abs(((trend.revenue - trend.previousRevenue) / trend.previousRevenue) * 100).toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">No earlier sales</span>
                        ),
                      ],
                    ]}
                  />
                  <TrendChart points={trend.points} />
                </Card>
              )}
              {payments && (
                <Card title={`Payments collected (${payments.scope})`}>
                  <Bars items={[...payments.modes, ...(payments.oldCreditReceived > 0 ? [{ name: "Old credit received", value: payments.oldCreditReceived }] : [])]} empty="Nothing collected." />
                  <div className="mt-2">
                    <Line left={<b>Collected</b>} right={<b className="text-slate-900">{money(payments.collected)}</b>} />
                    <Line left="Billed on credit (not collected at sale)" right={<Chip tone={payments.onCredit > 0 ? "warn" : "info"}>{money(payments.onCredit)}</Chip>} />
                  </div>
                </Card>
              )}
            </div>
          )}

          {(stock || purchases) && (
            <div className={`grid grid-cols-1 gap-2.5 ${stock && purchases ? "lg:grid-cols-2" : ""}`}>
              {stock && (
                <Card title="Inventory" action={<Link href="/inventory" className={openLink}>Open</Link>}>
                  <Minis
                    items={[
                      ["Stock units", stock.units.toLocaleString("en-IN")],
                      ["Value at cost", stock.valueAtCost === null ? <span className="text-xs text-slate-400">Not available</span> : money(stock.valueAtCost)],
                      ["Low stock", <span key="l" className="text-amber-700">{stock.lowCount}</span>],
                      ["Out of stock", <span key="o" className="text-rose-700">{stock.outCount}</span>],
                    ]}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <p className="text-[11px] text-slate-400 mb-1">Stock by category (units)</p>
                      <Bars items={stock.categories} format={n => n.toLocaleString("en-IN")} empty="No stock yet." />
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Fast moving · units sold in 30 days</p>
                      {stock.fast.length === 0 && <p className="text-[11px] text-slate-400 py-1">No sales in the last 30 days.</p>}
                      {stock.fast.map((p, i) => <Line key={i} left={p.name} right={<b>{p.value} sold</b>} />)}
                      <p className="text-[11px] text-slate-400 mt-1.5">Slow moving · no sale in 30 days</p>
                      {stock.slow === null && <p className="text-[11px] text-slate-400 py-1">Needs 30 days of sales history.</p>}
                      {stock.slow?.length === 0 && <p className="text-[11px] text-slate-400 py-1">Everything in stock has sold.</p>}
                      {stock.slow?.map((p, i) => <Line key={i} left={p.name} right={<Chip tone="warn">{p.value} in stock</Chip>} />)}
                    </div>
                  </div>
                </Card>
              )}
              {purchases && (
                <Card
                  title="Purchases"
                  action={
                    <span className="flex gap-3">
                      {access.actions.receiveGoods && <Link href="/purchases/grn" className={openLink}>Receive Goods</Link>}
                      <Link href="/purchases" className={openLink}>Open</Link>
                    </span>
                  }
                >
                  <Minis
                    items={[
                      ["All time", money(purchases.total)],
                      ["Today", money(purchases.today)],
                      ["This month", money(purchases.month)],
                      ["Returns (month)", purchases.returnsThisMonth],
                    ]}
                  />
                  <p className="text-[10px] text-slate-400 mb-1">Value of purchase orders, not counting cancelled ones.</p>
                  <Line left="Pending purchase orders" right={<b>{purchases.pendingOrders}</b>} />
                  <Line left="Waiting for approval" right={<b>{purchases.pendingApproval}</b>} />
                  <Line left="Pending goods receipts" right={<b>{purchases.pendingReceipts}</b>} />
                  <Line left="Overdue supplier payments" right={<Chip tone={purchases.overdueCount ? "bad" : "good"}>{money(purchases.overdueAmount)}</Chip>} />
                </Card>
              )}
            </div>
          )}

          {customers && (
            <Card title="Customers" action={<Link href="/customers" className={openLink}>Open</Link>}>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4 items-start">
                <Minis
                  items={[
                    ["Total", customers.total],
                    ["New this month", customers.newThisMonth],
                    ["Bought this month", customers.boughtThisMonth],
                    ["Bought last month", customers.boughtLastMonth],
                  ]}
                />
                <div>
                  <p className="text-[11px] text-slate-400 mb-1">Top customers by purchase value (all time)</p>
                  <Bars items={customers.top} empty="No sales linked to a saved customer yet." />
                </div>
              </div>
            </Card>
          )}

          <div ref={invoicesRef} className={`grid grid-cols-1 gap-2.5 ${purchases && access.sales ? "xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]" : ""}`}>
            {access.sales && <RecentInvoices refreshKey={refreshKey} />}
            {purchases && (
              <Card title="Recent purchases" action={<Link href="/purchases/orders" className={openLink}>Open</Link>}>
                {purchases.recent.length === 0 && <p className="text-xs text-slate-400 py-2">No purchase orders yet.</p>}
                {purchases.recent.map(p => (
                  <Line
                    key={p.id}
                    left={<><b className="text-slate-900">{p.number}</b> <span className="text-slate-400">· {p.supplier} · {new Date(p.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</span></>}
                    right={
                      <span className="flex items-center gap-2">
                        <b className="text-slate-900">{money(p.total)}</b>
                        <Chip tone={/Completed|Received/.test(p.status) ? "good" : /Cancel|Reject/.test(p.status) ? "info" : "warn"}>{p.status}</Chip>
                      </span>
                    }
                  />
                ))}
              </Card>
            )}
          </div>
        </div>
      </div>
    </SidebarLayout>
  );
}
