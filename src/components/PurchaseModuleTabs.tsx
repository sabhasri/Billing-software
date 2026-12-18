"use client";

import React from "react";
import { Truck, PackageCheck, FileText, RotateCcw } from "lucide-react";
import ModuleTabs, { ModuleTab } from "@/components/ModuleTabs";

const TABS: ModuleTab[] = [
  { name: "Purchase Orders", href: "/purchases", icon: Truck, exact: true },
  { name: "Goods Receipt (GRN)", href: "/purchases/grn", icon: PackageCheck, exact: true },
  { name: "Purchase Invoices", href: "/purchases/invoices", icon: FileText, exact: true },
  { name: "Purchase Returns", href: "/purchases/returns", icon: RotateCcw, exact: true },
];

export default function PurchaseModuleTabs() {
  return <ModuleTabs label="Purchase pages" tabs={TABS} />;
}
