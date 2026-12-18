"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface ModuleTab {
  name: string;
  href: string;
  icon: React.ElementType;
  /** Highlight only on this exact address, not on pages underneath it. */
  exact?: boolean;
}

/** The tab row under a page title, shared by Purchases, Employees and Accounting. */
export default function ModuleTabs({ tabs, label }: { tabs: ModuleTab[]; label: string }) {
  const pathname = usePathname();

  return (
    <nav aria-label={label} className="shrink-0 flex items-center gap-0.5 px-5 border-b border-line bg-white overflow-x-auto print:hidden">
      {tabs.map((tab) => {
        const isActive = pathname === tab.href || (!tab.exact && pathname.startsWith(`${tab.href}/`));
        const Icon = tab.icon;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors ${
              isActive ? "border-brand text-brand" : "border-transparent text-ink-muted hover:text-ink"
            }`}
          >
            <Icon size={14} strokeWidth={1.8} />
            {tab.name}
          </Link>
        );
      })}
    </nav>
  );
}
