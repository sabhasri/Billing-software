"use client";

import React, { useState, useEffect, useCallback } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import {
  FileText,
  Filter,
  Download,
  Printer,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Building2,
  Truck,
  Package,
  Layers,
  Sparkles,
} from "lucide-react";

type ReportType =
  | "supplier_purchase"
  | "purchase_order"
  | "purchase_invoice"
  | "grn"
  | "purchase_return"
  | "product_purchase"
  | "category_purchase"
  | "warehouse_purchase"
  | "gst_purchase"
  | "payables_report"
  | "kpi_report"
  | "executive_summary";

export default function ProcurementReportsPage() {
  const [reportType, setReportType] = useState<ReportType>("supplier_purchase");
  const [range, setRange] = useState<string>("month");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [search, setSearch] = useState<string>("");
  const [page, setPage] = useState<number>(1);

  const [loading, setLoading] = useState<boolean>(true);
  const [reportData, setReportData] = useState<any>(null);
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" } | null>(null);

  const showToast = (message: string, type: "success" | "error" = "success") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchReport = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      q.set("reportType", reportType);
      q.set("range", range);
      if (range === "custom" && startDate && endDate) {
        q.set("startDate", startDate);
        q.set("endDate", endDate);
      }
      if (search) q.set("search", search);
      q.set("page", page.toString());
      q.set("limit", "15");

      const res = await fetch(`/api/purchase-analytics/reports?${q.toString()}`);
      const json = await res.json();

      if (json.success) {
        setReportData(json.data);
      } else {
        showToast(json.error || "Failed to load report", "error");
      }
    } catch (e: any) {
      console.error("Report fetch error:", e);
      showToast("Error connecting to report server", "error");
    } finally {
      setLoading(false);
    }
  }, [reportType, range, startDate, endDate, search, page]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleExport = async (format: "CSV" | "EXCEL" | "PDF") => {
    if (!reportData?.records || reportData.records.length === 0) {
      return showToast("No report data available to export", "error");
    }
    try {
      const res = await fetch("/api/purchase-analytics/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportName: `BillMaster_${reportType.toUpperCase()}_Report`,
          format,
          data: reportData.records,
        }),
      });

      if (!res.ok) throw new Error("Failed to export report");

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `BillMaster_${reportType}_${new Date().toISOString().split("T")[0]}.${
        format === "PDF" ? "pdf" : format === "EXCEL" ? "xlsx" : "csv"
      }`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`Report exported as ${format} successfully!`);
    } catch (e: any) {
      showToast(e.message, "error");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const reportTypeList = [
    { id: "supplier_purchase", name: "Supplier Purchase Report" },
    { id: "purchase_order", name: "Purchase Order Report" },
    { id: "purchase_invoice", name: "Purchase Invoice Report" },
    { id: "grn", name: "Goods Receipt (GRN) Report" },
    { id: "purchase_return", name: "Purchase Return Report" },
    { id: "product_purchase", name: "Product Purchase Report" },
    { id: "category_purchase", name: "Category Purchase Report" },
    { id: "warehouse_purchase", name: "Warehouse Purchase Report" },
    { id: "gst_purchase", name: "GST Input Tax Report" },
    { id: "payables_report", name: "Outstanding Payables Report" },
    { id: "kpi_report", name: "Procurement KPI Report" },
    { id: "executive_summary", name: "Executive Summary Report" },
  ];

  return (
    <SidebarLayout>
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-lg shadow-xl text-white text-sm font-semibold flex items-center gap-2 ${
            toast.type === "error" ? "bg-rose-600" : "bg-violet-600"
          }`}
        >
          {toast.type === "error" ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          {toast.message}
        </div>
      )}

      <div className="bm-page">
        <PageHeader printable title={<>Procurement & Purchase Reports Module</>} subtitle="Generate, filter, print, and export 14 enterprise procurement reports.">
          <button
              onClick={() => handleExport("CSV")}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs rounded-xl border border-slate-200 transition-all"
            >
              <Download size={14} />
              <span>CSV</span>
            </button><button
              onClick={() => handleExport("EXCEL")}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-medium text-xs rounded-xl border border-emerald-200 transition-all"
            >
              <Download size={14} />
              <span>Excel (.xlsx)</span>
            </button><button
              onClick={() => handleExport("PDF")}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium text-xs rounded-xl border border-rose-200 transition-all"
            >
              <Download size={14} />
              <span>PDF</span>
            </button><button
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-violet-600 hover:bg-violet-700 text-white font-medium text-xs rounded-xl transition-all shadow-sm"
            >
              <Printer size={14} />
              <span>Print</span>
            </button>
        </PageHeader>
        <div className="bm-page-body">

        {/* REPORT TYPE SELECTOR TABS */}
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max">
            {reportTypeList.map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  setReportType(r.id as ReportType);
                  setPage(1);
                }}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
                  reportType === r.id
                    ? "bg-violet-600 text-white shadow-md shadow-violet-600/20 font-semibold"
                    : "bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
        </div>

        {/* FILTER BAR */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            {/* Search */}
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-3 top-2.5 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search report records..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
              />
            </div>

            {/* Range */}
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-700"
            >
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
              <option value="quarter">This Quarter</option>
              <option value="year">This Year</option>
              <option value="custom">Custom Date Range</option>
            </select>

            {range === "custom" && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium"
                />
                <span className="text-slate-400 text-xs">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium"
                />
              </div>
            )}
          </div>

          <button
            onClick={fetchReport}
            className="flex items-center gap-2 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-medium border border-slate-200 transition-all"
          >
            <RefreshCw size={14} className={loading ? "animate-spin text-emerald-600" : ""} />
            <span>Apply Filters</span>
          </button>
        </div>

        {/* REPORT DATA GRID TABLE */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-base">
              {reportTypeList.find((r) => r.id === reportType)?.name}
            </h3>
            <span className="text-xs text-slate-500">
              Total Records: {reportData?.pagination?.totalRecords || 0}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-slate-500 uppercase font-semibold text-[11px] tracking-wider border-b border-slate-200">
                <tr>
                  {reportData?.records?.[0] ? (
                    Object.keys(reportData.records[0])
                      .filter((k) => k !== "id")
                      .map((key) => (
                        <th key={key} className="px-5 py-3.5">
                          {key.replace(/([A-Z])/g, " $1").toUpperCase()}
                        </th>
                      ))
                  ) : (
                    <th className="px-5 py-3.5">Columns</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData?.records?.map((row: any, idx: number) => (
                  <tr key={row.id || idx} className="hover:bg-slate-50/80 transition-colors">
                    {Object.keys(row)
                      .filter((k) => k !== "id")
                      .map((key) => {
                        const val = row[key];
                        return (
                          <td key={key} className="px-5 py-3.5 font-medium text-slate-800">
                            {typeof val === "number" && key.toLowerCase().includes("total")
                              ? `₹${val.toLocaleString()}`
                              : String(val ?? "N/A")}
                          </td>
                        );
                      })}
                  </tr>
                ))}

                {(!reportData?.records || reportData.records.length === 0) && (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-slate-400">
                      {loading ? "Loading report records..." : "No report data matches the selected filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* PAGINATION FOOTER */}
          {reportData?.pagination && (
            <div className="p-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span>
                Page {reportData.pagination.page} of {reportData.pagination.totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40 hover:bg-slate-100"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  disabled={page >= reportData.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40 hover:bg-slate-100"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
        </div>
      </div>
    </SidebarLayout>
  );
}
