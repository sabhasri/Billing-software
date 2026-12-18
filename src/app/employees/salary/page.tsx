"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import EmployeeModuleTabs from "@/components/EmployeeModuleTabs";
import {
  IndianRupee,
  Plus,
  Edit,
  History,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  TrendingUp,
  Calendar,
} from "lucide-react";

// Local calendar date (toISOString() gives the UTC date, which is "yesterday" in India before 05:30).
function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface EmployeeOption {
  id: string;
  name: string;
  employeeCode: string;
  department: string;
  designation: string;
  basicSalary: number;
}

interface SalaryStructure {
  id: string;
  userId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  effectiveFrom: string;
  effectiveTo?: string | null;
  basicSalary: number;
  hra: number;
  allowances: number;
  otherEarnings: number;
  grossSalary: number;
  pfDeduction: number;
  profTaxDeduction: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  status: "Active" | "Historical" | "Inactive";
  notes?: string;
  createdAt: string;
}

export default function SalaryStructurePage() {
  const [structures, setStructures] = useState<SalaryStructure[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("Active");

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingStructure, setEditingStructure] = useState<SalaryStructure | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");

  // History Drawer State
  const [historyUser, setHistoryUser] = useState<EmployeeOption | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    userId: "",
    effectiveFrom: todayLocal(),
    basicSalary: 20000,
    hra: 8000,
    allowances: 2000,
    otherEarnings: 0,
    notes: "",
  });

  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    fetchSalaryStructures();
  }, []);

  const fetchSalaryStructures = async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/salary-structures");
      const data = await res.json();
      if (!res.ok) {
        setErrorMessage(data.error || data.message || "Failed to load salary structures");
        setStructures([]);
        return;
      }
      setStructures(data.salaryStructures || []);
      setEmployees(data.employees || []);
    } catch (err: any) {
      console.error("Error fetching salary structures:", err);
      setErrorMessage("An unexpected error occurred while loading salary structures.");
    } finally {
      setLoading(false);
    }
  };

  // Live Calculation Helpers (Section 4)
  const calculatedGross = useMemo(() => {
    const b = Number(formData.basicSalary) || 0;
    const h = Number(formData.hra) || 0;
    const a = Number(formData.allowances) || 0;
    const o = Number(formData.otherEarnings) || 0;
    return b + h + a + o;
  }, [formData.basicSalary, formData.hra, formData.allowances, formData.otherEarnings]);

  // Statistics
  const stats = useMemo(() => {
    const activeList = structures.filter((s) => s.status === "Active");
    const totalActive = activeList.length;
    const totalGrossPayroll = activeList.reduce((acc, curr) => acc + curr.grossSalary, 0);
    const avgGross = totalActive > 0 ? Math.round(totalGrossPayroll / totalActive) : 0;
    return { totalActive, totalGrossPayroll, avgGross };
  }, [structures]);

  // Filtered List
  const filteredStructures = useMemo(() => {
    return structures.filter((s) => {
      const matchesSearch =
        !searchTerm ||
        s.employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.employeeCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.department.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus = statusFilter === "All" || s.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [structures, searchTerm, statusFilter]);

  // Employee Salary History
  const userSalaryHistory = useMemo(() => {
    if (!historyUser) return [];
    return structures
      .filter((s) => s.userId === historyUser.id)
      .sort((a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime());
  }, [structures, historyUser]);

  const openCreateModal = (emp?: EmployeeOption) => {
    setEditingStructure(null);
    const targetUserId = emp ? emp.id : employees.length > 0 ? employees[0].id : "";
    const baseSal = emp ? emp.basicSalary || 20000 : 20000;

    setFormData({
      userId: targetUserId,
      effectiveFrom: todayLocal(),
      basicSalary: baseSal,
      hra: Math.round(baseSal * 0.4),
      allowances: 2000,
      otherEarnings: 0,
      notes: "",
    });
    setFormError("");
    setShowModal(true);
  };

  const openEditModal = (s: SalaryStructure) => {
    setEditingStructure(s);
    setFormData({
      userId: s.userId,
      effectiveFrom: s.effectiveFrom,
      basicSalary: s.basicSalary,
      hra: s.hra,
      allowances: s.allowances,
      otherEarnings: s.otherEarnings,
      notes: s.notes || "",
    });
    setFormError("");
    setShowModal(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    if (!formData.userId) {
      setFormError("Employee selection is required.");
      return;
    }
    if (formData.basicSalary < 0 || formData.hra < 0 || formData.allowances < 0 || formData.otherEarnings < 0) {
      setFormError("Earnings components cannot be negative numeric values.");
      return;
    }

    setSubmitting(true);
    try {
      const url = editingStructure ? `/api/salary-structures/${editingStructure.id}` : "/api/salary-structures";
      const method = editingStructure ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: formData.userId,
          effectiveFrom: formData.effectiveFrom,
          basicSalary: Number(formData.basicSalary),
          hra: Number(formData.hra),
          allowances: Number(formData.allowances),
          otherEarnings: Number(formData.otherEarnings),
          notes: formData.notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save salary structure");

      setShowModal(false);
      await fetchSalaryStructures();
    } catch (err: any) {
      setFormError(err.message || "Failed to save salary structure.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SidebarLayout title="Salary Structure">
      <div className="bm-page">
        <PageHeader title="Employee Salary Structure" subtitle="Manage employee earnings, effective dates, and revision history. PF, ESI, tax and loss-of-pay deductions are calculated automatically at payroll.">
          <button
            onClick={() => openCreateModal()}
            className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
          >
            <Plus size={12} /> Configure New Salary
          </button>
        </PageHeader>
        <EmployeeModuleTabs />
        <div className="bm-page-body">
        


        {errorMessage && (
          <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center justify-between shadow-sm">
            <div className="flex items-center gap-2 font-bold">
              <AlertCircle size={16} className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button onClick={() => fetchSalaryStructures()} className="underline font-extrabold hover:text-rose-900 cursor-pointer">
              Retry
            </button>
          </div>
        )}

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{stats.totalActive}</b> active salaries</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">₹{stats.totalGrossPayroll.toLocaleString("en-IN")}</b> monthly gross payroll</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">₹{stats.avgGross.toLocaleString("en-IN")}</b> avg gross salary</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-amber-700"><b className="text-[13px]">{structures.length}</b> total structures</span>
        </div>

        {/* Filter toolbar */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by Employee ID, Name, or Department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="Active">Active Salaries Only</option>
            <option value="Historical">Historical Revisions</option>
            <option value="All">All Salary Records</option>
          </select>

          <button
            onClick={fetchSalaryStructures}
            title="Refresh List"
            className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center transition-colors"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>

          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {filteredStructures.length} / {structures.length} records
          </span>
        </div>

        {/* Salary Structure Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Employee</th>
                  <th className="py-2.5 text-left">Department &amp; Designation</th>
                  <th className="py-2.5 text-left">Effective From</th>
                  <th className="py-2.5 text-right">Basic Salary</th>
                  <th className="py-2.5 text-right">Gross Salary</th>
                  <th className="py-2.5 text-center">Status</th>
                  <th className="py-2.5 text-center px-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                      Loading salary structure records...
                    </td>
                  </tr>
                ) : filteredStructures.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 font-medium">
                      No salary structures found matching the filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredStructures.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                            {s.employeeName?.charAt(0) || "?"}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900">{s.employeeName}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{s.employeeCode}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-2">
                        <span className="font-bold text-violet-700">{s.department}</span>
                        <p className="text-[10.5px] text-slate-500 font-semibold mt-0.5">{s.designation}</p>
                      </td>

                      <td className="py-2 font-mono text-slate-600">
                        {s.effectiveFrom}
                      </td>

                      <td className="py-2 text-right font-mono text-slate-600">
                        ₹{s.basicSalary.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>

                      <td className="py-2 text-right font-mono font-black text-emerald-700">
                        ₹{s.grossSalary.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>

                      <td className="py-2 text-center">
                        {s.status === "Active" ? (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black border bg-emerald-50 border-emerald-200 text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 size={10} /> Active
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[9px] font-black border bg-slate-100 text-slate-500 inline-flex items-center gap-1">
                            <History size={10} /> Historical
                          </span>
                        )}
                      </td>

                      <td className="py-2 text-center px-3">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => {
                              const matchEmp = employees.find((e) => e.id === s.userId);
                              setHistoryUser(matchEmp || { id: s.userId, name: s.employeeName, employeeCode: s.employeeCode, department: s.department, designation: s.designation, basicSalary: s.basicSalary });
                            }}
                            title="View Revision History"
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                          >
                            <History size={12} />
                          </button>

                          <button
                            onClick={() => openEditModal(s)}
                            title="Edit / Revise Salary"
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
                          >
                            <Edit size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* MODAL: CONFIGURE / REVISE SALARY STRUCTURE (SECTION 11) */}
        {showModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-extrabold text-base flex items-center gap-2">
                    <IndianRupee size={18} className="text-emerald-400" />
                    {editingStructure ? `Edit Salary Structure: ${editingStructure.employeeName}` : "Configure Employee Salary Structure"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Define earnings and the effective date for employee compensation
                  </p>
                </div>
                <button
                  onClick={() => setShowModal(false)}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitForm} className="p-6 space-y-5 max-h-[85vh] overflow-y-auto">
                {formError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Select Employee *</label>
                    <select
                      disabled={!!editingStructure}
                      value={formData.userId}
                      onChange={(e) => {
                        const uid = e.target.value;
                        const match = employees.find((emp) => emp.id === uid);
                        const bSal = match ? match.basicSalary || 20000 : 20000;
                        setFormData({
                          ...formData,
                          userId: uid,
                          basicSalary: bSal,
                          hra: Math.round(bSal * 0.4),
                        });
                      }}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer disabled:bg-slate-100"
                      required
                    >
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employeeCode} - {emp.name} ({emp.department})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Effective From Date *</label>
                    <input
                      type="date"
                      value={formData.effectiveFrom}
                      onChange={(e) => setFormData({ ...formData, effectiveFrom: e.target.value })}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                      required
                    />
                  </div>
                </div>

                {/* EARNINGS SECTION */}
                <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-100 space-y-3">
                  <h4 className="font-extrabold text-xs text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp size={14} /> Earnings Components
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-600">Basic Salary (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.basicSalary}
                        onChange={(e) => setFormData({ ...formData, basicSalary: parseFloat(e.target.value) || 0 })}
                        className="mt-1 w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono font-bold bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-600">House Rent Allowance - HRA (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.hra}
                        onChange={(e) => setFormData({ ...formData, hra: parseFloat(e.target.value) || 0 })}
                        className="mt-1 w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono font-bold bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-600">Special Allowances (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.allowances}
                        onChange={(e) => setFormData({ ...formData, allowances: parseFloat(e.target.value) || 0 })}
                        className="mt-1 w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono font-bold bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-600">Other Earnings (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={formData.otherEarnings}
                        onChange={(e) => setFormData({ ...formData, otherEarnings: parseFloat(e.target.value) || 0 })}
                        className="mt-1 w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono font-bold bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-emerald-200 flex justify-between items-center text-xs font-black text-emerald-900">
                    <span>Gross Salary (Total Earnings):</span>
                    <span className="font-mono text-sm">₹{calculatedGross.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  </div>
                </div>

                {/* DEDUCTIONS NOTE */}
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] font-semibold text-slate-500 leading-relaxed">
                  Deductions are not entered here. When payroll runs, PF, ESI, Professional Tax and TDS are calculated
                  from <b className="text-slate-700">Settings → Payroll Settings</b>, and loss of pay is calculated from attendance.
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Notes / Revision Reason</label>
                  <input
                    type="text"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    placeholder="e.g. Annual appraisal salary revision for 2026"
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 border border-slate-200 text-xs font-bold rounded-xl text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-md shadow-violet-600/20 cursor-pointer flex items-center gap-2"
                  >
                    {submitting ? "Saving..." : editingStructure ? "Update Salary Structure" : "Save Salary Structure"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* DRAWER: SALARY REVISION HISTORY (SECTION 6) */}
        {historyUser && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex justify-end">
            <div className="bg-white w-full max-w-xl h-full shadow-2xl p-6 overflow-y-auto flex flex-col justify-between animate-in slide-in-from-right duration-200">
              <div className="space-y-6">
                <div className="flex justify-between items-start border-b border-slate-100 pb-4">
                  <div>
                    <span className="font-mono text-xs font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                      {historyUser.employeeCode}
                    </span>
                    <h2 className="text-xl font-extrabold text-slate-900 mt-1">{historyUser.name}</h2>
                    <p className="text-xs font-bold text-emerald-700">{historyUser.designation} ({historyUser.department})</p>
                  </div>
                  <button
                    onClick={() => setHistoryUser(null)}
                    className="text-slate-400 hover:text-slate-600 p-1"
                  >
                    <X size={20} />
                  </button>
                </div>

                <div>
                  <h4 className="font-extrabold text-xs text-slate-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <History size={16} className="text-emerald-600" />
                    Salary Revision History
                  </h4>

                  {userSalaryHistory.length === 0 ? (
                    <p className="text-xs text-slate-400 py-6 text-center">No salary structure records found for this employee.</p>
                  ) : (
                    <div className="space-y-3">
                      {userSalaryHistory.map((s) => (
                        <div
                          key={s.id}
                          className={`p-4 rounded-xl border ${
                            s.status === "Active"
                              ? "bg-emerald-50/40 border-emerald-200 shadow-sm"
                              : "bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div className="flex justify-between items-center border-b border-slate-200/60 pb-2">
                            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                              <Calendar size={13} className="text-slate-400" />
                              Effective: {s.effectiveFrom} {s.effectiveTo ? `to ${s.effectiveTo}` : "(Current)"}
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                s.status === "Active"
                                  ? "bg-violet-600 text-white"
                                  : "bg-slate-200 text-slate-700"
                              }`}
                            >
                              {s.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-3 text-xs">
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase block">Basic Salary</span>
                              <span className="font-mono font-bold text-slate-900">₹{s.basicSalary.toLocaleString("en-IN")}</span>
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase block">Gross Salary</span>
                              <span className="font-mono font-black text-emerald-700">₹{s.grossSalary.toLocaleString("en-IN")}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100">
                <button
                  onClick={() => {
                    const emp = historyUser;
                    setHistoryUser(null);
                    openCreateModal(emp);
                  }}
                  className="w-full py-2.5 bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} /> Revise Employee Salary
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    </SidebarLayout>
  );
}
