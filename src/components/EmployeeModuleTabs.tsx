"use client";

import React from "react";
import { Users, CalendarCheck, IndianRupee, Wallet } from "lucide-react";
import ModuleTabs, { ModuleTab } from "@/components/ModuleTabs";

const TABS: ModuleTab[] = [
  { name: "Employees", href: "/employees", icon: Users, exact: true },
  { name: "Attendance", href: "/employees/attendance", icon: CalendarCheck },
  { name: "Salary Structure", href: "/employees/salary", icon: IndianRupee },
  { name: "Payroll", href: "/employees/payroll", icon: Wallet },
];

export default function EmployeeModuleTabs() {
  return <ModuleTabs label="Employee pages" tabs={TABS} />;
}
