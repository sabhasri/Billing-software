"use client";

import React from "react";
import { BookOpen, ScrollText, NotebookPen, ArrowDownLeft, ArrowUpRight, Landmark, Wallet, FileBarChart } from "lucide-react";
import ModuleTabs, { ModuleTab } from "@/components/ModuleTabs";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { hasClientPermission } from "@/lib/clientPermissions";

// Each permission is the one the page itself already checks with PermissionGuard.
const ACCOUNTING_TABS: (ModuleTab & { permission: string })[] = [
  { name: "Chart of Accounts",    href: "/accounting/accounts",    icon: BookOpen,      permission: "accounts.view" },
  { name: "General Ledger",       href: "/accounting/ledger",      icon: ScrollText,    permission: "ledger.view" },
  { name: "Journal Entries",      href: "/accounting/journal",     icon: NotebookPen,   permission: "journal.view" },
  { name: "Receivables",          href: "/accounting/receivables", icon: ArrowDownLeft, permission: "receivables.view" },
  { name: "Payables",             href: "/accounting/payables",    icon: ArrowUpRight,  permission: "payables.view" },
  { name: "Cash & Bank",          href: "/accounting/cash-bank",   icon: Landmark,      permission: "cash.view" },
  { name: "Expenses",             href: "/accounting/expenses",    icon: Wallet,        permission: "expenses.view" },
  { name: "Financial Statements", href: "/accounting/finance",     icon: FileBarChart,  permission: "reports.financial" },
];

/** The accounting pages this user is allowed to open. */
export function allowedAccountingTabs(user: unknown) {
  return ACCOUNTING_TABS.filter(tab => hasClientPermission(user, tab.permission));
}

export default function AccountingModuleTabs() {
  const { user } = useCurrentUser();
  return <ModuleTabs label="Accounting pages" tabs={allowedAccountingTabs(user)} />;
}
