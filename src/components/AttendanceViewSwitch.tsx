"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const VIEWS = [
  { name: "Daily Sheet", href: "/employees/attendance" },
  { name: "Report", href: "/employees/attendance/report" },
];

export default function AttendanceViewSwitch() {
  const pathname = usePathname();

  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
      {VIEWS.map((v) => (
        <Link
          key={v.href}
          href={v.href}
          className={`px-3 h-7 flex items-center rounded-md text-[11.5px] font-bold transition-colors ${
            pathname === v.href ? "bg-violet-600 text-white" : "text-slate-500 hover:text-slate-800"
          }`}
        >
          {v.name}
        </Link>
      ))}
    </div>
  );
}
