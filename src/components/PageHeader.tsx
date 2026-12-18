import React from "react";

interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Keep the title bar when the page is printed. */
  printable?: boolean;
  /** Page actions, shown on the right. */
  children?: React.ReactNode;
}

/** The title bar used across the app, matching the POS Checkout Terminal screen. */
export default function PageHeader({ title, subtitle, printable, children }: PageHeaderProps) {
  return (
    <div className={`shrink-0 flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 border-b border-slate-200 bg-white ${printable ? "" : "print:hidden"}`}>
      <div className="min-w-0">
        <h1 className="text-[17px] font-bold text-slate-900 leading-tight">{title}</h1>
        {subtitle && <div className="text-xs text-slate-400">{subtitle}</div>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
