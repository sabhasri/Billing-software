"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Receipt,
  Package,
  Settings,
  Bell,
  AlertTriangle,
  Warehouse,
  Users,
  Truck,
  BarChart3,
  Shield,
  FolderTree,
  Activity,
  Building2,
  Handshake,
  LogOut,
  ScrollText,
  Undo2,
  UserCog,
  Search,
  Clock,
  ChevronDown,
  BookOpen,
} from "lucide-react";
import { store as storeLocal, Product } from "@/lib/store";
import { useCurrentUser, clearUserCache } from "@/hooks/useCurrentUser";
import { useStore } from "@/hooks/useStore";
import { SessionTimeoutGuard } from "@/components/SessionTimeoutGuard";
import { allowedAccountingTabs } from "@/components/AccountingModuleTabs";

interface SidebarLayoutProps {
  children: React.ReactNode;
  title?: string;
}

type NavItem = {
  name: string;
  href: string;
  icon: React.ElementType;
  permission: string | null;
  section?: "others";
};

const NAV_ITEMS: NavItem[] = [
  { name: "Dashboard",           href: "/",               icon: LayoutDashboard, permission: null },
  { name: "POS Billing",         href: "/pos",            icon: Receipt,         permission: "billing.view" },
  { name: "Products",            href: "/products",       icon: Package,         permission: "products.view" },
  { name: "Categories",          href: "/categories",     icon: FolderTree,      permission: "products.view" },
  { name: "Inventory",           href: "/inventory",      icon: Warehouse,       permission: "inventory.view" },
  { name: "Warehouses",          href: "/warehouses",     icon: Building2,       permission: "inventory.view" },
  { name: "Purchases",           href: "/purchases",      icon: Truck,           permission: "suppliers.view" },
  { name: "Suppliers",           href: "/suppliers",      icon: Handshake,       permission: "suppliers.view" },
  { name: "Customers",           href: "/customers",      icon: Users,           permission: "customers.view" },
  { name: "Sales Returns",       href: "/sales-returns",  icon: Undo2,           permission: "customers.view" },
  { name: "Employees",           href: "/employees",      icon: UserCog,         permission: "settings.manage" },
  { name: "Reports & Analytics", href: "/reports",        icon: BarChart3,       permission: "reports.view" },
  { name: "Login Activity",      href: "/login-activity", icon: Activity,        permission: "settings.manage", section: "others" },
  { name: "Audit Logs",          href: "/audit-logs",     icon: ScrollText,      permission: "settings.manage", section: "others" },
  { name: "Roles & Permissions", href: "/permissions",    icon: Shield,          permission: "settings.manage", section: "others" },
  { name: "Settings",            href: "/settings",       icon: Settings,        permission: "settings.manage", section: "others" },
];

/** A menu item stays highlighted on its own sub-pages, e.g. /purchases/grn highlights Purchases. */
function isActivePath(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href.startsWith("/accounting")) return pathname.startsWith("/accounting");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function HeaderClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!now) return null;
  const [time, period] = now
    .toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })
    .split(" ");

  return (
    <div className="hidden lg:flex items-center gap-1.5">
      <Clock size={15} className="text-danger" />
      <span className="text-[13px] font-bold text-ink tabular-nums">{time}</span>
      <span className="text-[10px] font-semibold text-ink-muted">{period}</span>
    </div>
  );
}

export default function SidebarLayout({ children }: SidebarLayoutProps) {
  const pathname = usePathname();
  const router = useRouter();

  const [showNotifications, setShowNotifications] = useState(false);
  const [lowStockProducts, setLowStockProducts] = useState<Product[]>([]);
  const { user: currentUser, error } = useCurrentUser();
  const { store } = useStore();
  const [mounted, setMounted] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuFilter, setMenuFilter] = useState("");
  const [jumpQuery, setJumpQuery] = useState("");
  const [showUserMenu, setShowUserMenu] = useState(false);

  const menuSearchRef = useRef<HTMLInputElement>(null);
  const jumpRef = useRef<HTMLInputElement>(null);
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || typeof e.key !== "string") return;
      const key = e.key.toLowerCase();
      if (key === "k") {
        e.preventDefault();
        jumpRef.current?.focus();
      } else if (key === "f") {
        e.preventDefault();
        menuSearchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Each page renders its own sidebar, so bring the current item back into view on short screens.
  useEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ block: "nearest" });
  }, [pathname, currentUser]);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch (e) {
      console.error("Logout error:", e);
    } finally {
      clearUserCache();
      window.location.href = "/login";
    }
  };

  const getInitials = (name: string) => {
    if (!name) return "";
    if (name.toLowerCase() === "unknown user") return "U";
    return name
      .split(" ")
      .filter(Boolean)
      .map(n => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  useEffect(() => {
    // Calculate low stock warnings
    const prods = storeLocal.getProducts();
    const low = prods.filter(p => p.stock <= p.minStock);
    setLowStockProducts(low);
  }, [pathname]);

  useEffect(() => {
    if (error) {
      console.error("Failed to load current user in SidebarLayout", error);
    }
  }, [error]);

  // Filter nav items based on user permissions — Dashboard always visible
  const permittedItems = NAV_ITEMS.filter(item => {
    if (!item.permission) return true;
    if (!currentUser) return false;
    const roleName = currentUser.role?.name;
    if (roleName === "Admin") return true;
    const permissions: any[] = currentUser.permissions || currentUser.role?.permissions || [];
    const [moduleKey] = item.permission.split(".");
    const match = permissions.find((p: any) => (p.category || "").toLowerCase() === moduleKey);
    if (!match) return false;
    return !!match.canView;
  });

  // Accounting is shown only if at least one of its pages' own permission checks would pass.
  const accountingTabs = allowedAccountingTabs(currentUser);
  const navItems: NavItem[] = [...permittedItems];
  if (accountingTabs.length > 0) {
    const firstOther = navItems.findIndex(i => i.section === "others");
    navItems.splice(firstOther < 0 ? navItems.length : firstOther, 0, {
      name: "Accounting",
      href: accountingTabs[0].href,
      icon: BookOpen,
      permission: null,
    });
  }

  // Flat list of every reachable page, used by the header search.
  const allPages = [
    ...navItems.map(i => ({ name: i.name, href: i.href })),
    ...accountingTabs.map(t => ({ name: `Accounting: ${t.name}`, href: t.href })),
  ];
  const jumpMatches = jumpQuery.trim()
    ? allPages.filter(p => p.name.toLowerCase().includes(jumpQuery.trim().toLowerCase())).slice(0, 8)
    : [];

  const goTo = (href: string) => {
    setJumpQuery("");
    jumpRef.current?.blur();
    router.push(href);
  };

  const filterText = menuFilter.trim().toLowerCase();
  const matchesFilter = (item: NavItem) => !filterText || item.name.toLowerCase().includes(filterText);
  const mainItems = navItems.filter(i => !i.section && matchesFilter(i));
  const otherItems = navItems.filter(i => i.section === "others" && matchesFilter(i));
  const storeName = mounted && store?.name ? store.name : "Store";

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = isActivePath(pathname, item.href);
    return (
      <Link
        key={item.name}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12.5px] transition-colors ${
          active ? "bg-brand-soft text-brand font-semibold" : "text-ink/80 font-medium hover:bg-field hover:text-ink"
        }`}
      >
        <Icon size={16} strokeWidth={1.8} className="shrink-0" />
        <span className="truncate">{item.name}</span>
      </Link>
    );
  };

  return (
    <SessionTimeoutGuard>
      <div className="bm-shell flex min-h-screen bg-page text-ink font-sans antialiased">

        {/* LEFT SIDEBAR NAVIGATION */}
        <aside className="w-[216px] h-screen sticky top-0 bg-white flex flex-col border-r border-line shrink-0 z-20 print:hidden">
          <div className="h-16 flex items-center gap-2.5 px-3.5 border-b border-line shrink-0">
            <div className="w-[34px] h-[34px] rounded-lg bg-brand flex items-center justify-center text-white overflow-hidden shrink-0">
              {mounted && store?.logo ? (
                <img src={store.logo} alt="Company Logo" className="w-full h-full object-cover" />
              ) : (
                <Receipt size={18} />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-ink font-bold text-sm leading-tight truncate" title={storeName}>
                {storeName}
              </h1>
              <p className="text-ink-muted text-[11px] font-medium truncate">
                {mounted && store?.businessType ? store.businessType : "Retail"}
              </p>
            </div>
          </div>

          <div className="px-3 pt-2.5 pb-1 shrink-0">
            <div className="flex items-center gap-2 bg-field border border-line rounded-lg px-2.5 py-1.5 focus-within:border-brand">
              <Search size={14} className="text-ink-muted shrink-0" />
              <input
                ref={menuSearchRef}
                value={menuFilter}
                onChange={e => setMenuFilter(e.target.value)}
                onKeyDown={e => e.key === "Escape" && (setMenuFilter(""), e.currentTarget.blur())}
                placeholder="Find menu..."
                aria-label="Find menu"
                className="flex-1 min-w-0 bg-transparent text-xs text-ink focus:outline-none"
              />
              <kbd className="text-[9.5px] font-semibold text-ink-muted bg-white border border-line rounded px-1">Ctrl+F</kbd>
            </div>
          </div>

          <nav ref={navRef} aria-label="Main menu" className="flex-1 min-h-0 overflow-y-auto px-2.5 py-1 space-y-px">
            {mainItems.map(renderItem)}
            {otherItems.length > 0 && (
              <>
                <p className="mt-2 mb-1 px-2.5 pt-2 border-t border-line text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  Others
                </p>
                {otherItems.map(renderItem)}
              </>
            )}
            {mainItems.length === 0 && otherItems.length === 0 && filterText && (
              <p className="px-2.5 py-2 text-xs text-ink-muted">No menu found.</p>
            )}
          </nav>

          <div className="shrink-0 px-3.5 py-2.5 border-t border-line flex items-center gap-2.5">
            {!mounted || !currentUser ? (
              <>
                <div className="w-8 h-8 rounded-full bg-brand-soft animate-pulse"></div>
                <div className="h-3 w-20 bg-brand-soft rounded animate-pulse"></div>
              </>
            ) : (
              <>
                <div className="w-8 h-8 rounded-full bg-brand flex items-center justify-center text-white font-bold text-[11px] shrink-0">
                  {getInitials(currentUser.name)}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-ink truncate leading-tight">{currentUser.name}</p>
                  <p className="text-[10.5px] text-ink-muted font-medium truncate leading-tight">{currentUser.role?.name || "Unknown Role"}</p>
                </div>
              </>
            )}
            <button
              onClick={handleLogout}
              disabled={loggingOut}
              title="Sign Out"
              aria-label="Sign Out"
              className="ml-auto p-1.5 rounded-lg text-ink-muted hover:text-danger hover:bg-rose-50 transition-colors shrink-0 cursor-pointer"
            >
              <LogOut size={15} />
            </button>
          </div>
        </aside>

        {/* RIGHT MAIN PANEL */}
        <div className="flex-1 flex flex-col min-w-0">

          {/* HEADER BAR */}
          <header className="h-16 bg-white border-b border-line flex items-center justify-between gap-4 px-5 shrink-0 z-30 print:hidden">
            <div className="relative w-full max-w-[340px]">
              <div className="flex items-center gap-2 bg-field border border-line rounded-lg px-3 py-1.5 focus-within:border-brand">
                <Search size={15} className="text-ink-muted shrink-0" />
                <input
                  ref={jumpRef}
                  value={jumpQuery}
                  onChange={e => setJumpQuery(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === "Enter" && jumpMatches[0]) goTo(jumpMatches[0].href);
                    if (e.key === "Escape") {
                      setJumpQuery("");
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder="Search anything..."
                  aria-label="Search pages"
                  className="flex-1 min-w-0 bg-transparent text-xs text-ink focus:outline-none"
                />
                <kbd className="text-[9.5px] font-semibold text-ink-muted bg-white border border-line rounded px-1">Ctrl+K</kbd>
              </div>
              {jumpQuery.trim() && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-line rounded-lg shadow-xl z-50 py-1">
                  {jumpMatches.length === 0 && <p className="px-3 py-2 text-xs text-ink-muted">No page found.</p>}
                  {jumpMatches.map(p => (
                    <button
                      key={p.name}
                      onMouseDown={e => e.preventDefault()}
                      onClick={() => goTo(p.href)}
                      className="w-full text-left px-3 py-1.5 text-xs font-semibold text-ink hover:bg-brand-soft hover:text-brand"
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <HeaderClock />

              {/* Notification Bell */}
              <div className="relative">
                <button
                  onClick={() => {
                    setShowNotifications(v => !v);
                    setShowUserMenu(false);
                  }}
                  aria-label="Notifications"
                  aria-expanded={showNotifications}
                  className="w-8 h-8 rounded-lg hover:bg-field flex items-center justify-center text-ink-muted relative"
                >
                  <Bell size={17} />
                  {lowStockProducts.length > 0 && (
                    <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-danger"></span>
                  )}
                </button>

                {showNotifications && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border border-line rounded-xl shadow-xl z-50 p-4">
                    <div className="flex justify-between items-center mb-3">
                      <h3 className="font-bold text-sm text-ink">Low Stock Warnings</h3>
                      <span className="text-[10px] bg-rose-50 text-rose-700 px-2 py-0.5 rounded-full font-bold">
                        {lowStockProducts.length} items
                      </span>
                    </div>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {lowStockProducts.map(p => (
                        <div key={p.id} className="p-2 bg-rose-50/50 rounded-lg border border-line flex gap-2">
                          <AlertTriangle className="text-danger shrink-0" size={14} />
                          <p className="text-[11px] text-ink"><b>{p.name}</b> stock is low: {p.stock} remaining</p>
                        </div>
                      ))}
                      {lowStockProducts.length === 0 && (
                        <p className="text-xs text-ink-muted py-4 text-center">No alerts. All stocks healthy!</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* User menu */}
              {!mounted || !currentUser ? (
                <div className="w-8 h-8 rounded-full bg-brand-soft animate-pulse"></div>
              ) : (
                <div className="relative">
                  <button
                    onClick={() => {
                      setShowUserMenu(v => !v);
                      setShowNotifications(false);
                    }}
                    aria-expanded={showUserMenu}
                    aria-label="Account menu"
                    className="flex items-center gap-2"
                  >
                    <span className="w-8 h-8 rounded-full bg-brand flex items-center justify-center text-white font-bold text-[11px]">
                      {getInitials(currentUser.name)}
                    </span>
                    <span className="hidden md:inline text-[13px] font-semibold text-ink">{currentUser.name}</span>
                    <ChevronDown size={13} className="text-ink-muted" />
                  </button>
                  {showUserMenu && (
                    <div className="absolute right-0 mt-2 w-44 bg-white border border-line rounded-lg shadow-xl z-50 py-1">
                      <p className="px-3 py-1.5 text-[10px] font-bold uppercase text-ink-muted">{currentUser.role?.name || "Unknown Role"}</p>
                      <button
                        onClick={handleLogout}
                        disabled={loggingOut}
                        className="w-full px-3 py-2 text-xs font-semibold text-ink hover:bg-rose-50 hover:text-danger flex items-center gap-2"
                      >
                        <LogOut size={14} />
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          {/* CONTAINER FOR VIEWS */}
          <div className="flex-1 overflow-hidden">
            {children}
          </div>

        </div>
      </div>
    </SessionTimeoutGuard>
  );
}
