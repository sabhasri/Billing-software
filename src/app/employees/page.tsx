"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import EmployeeModuleTabs from "@/components/EmployeeModuleTabs";
import {
  UserPlus,
  Edit,
  Eye,
  Briefcase,
  Calendar,
  Phone,
  Mail,
  MapPin,
  AlertCircle,
  X,
  RefreshCw,
  ShieldCheck,
  IndianRupee,
  Lock,
  UserCheck,
} from "lucide-react";

interface Employee {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  department: string;
  designation: string;
  dateOfJoining: string;
  roleId?: string;
  role: string;
  storeId?: string;
  storeName?: string;
  status: "Active" | "Inactive";
  address?: string;
  emergencyContact?: string;
  basicSalary: number;
  lastLogin?: string | null;
  createdAt: string;
}

interface StoreOption {
  id: string;
  name: string;
}

interface RoleOption {
  id: string;
  name: string;
}

const DEPARTMENTS = [
  "Administration",
  "Sales",
  "Inventory",
  "Purchase",
  "Accounts",
  "HR",
  "Management",
];

const DESIGNATIONS = [
  "Admin",
  "Manager",
  "Cashier",
  "Sales Executive",
  "Inventory Staff",
  "Purchase Executive",
  "Accountant",
  "HR Executive",
];

export default function EmployeeManagementPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [stores, setStores] = useState<StoreOption[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDept, setSelectedDept] = useState("All");
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [selectedStoreFilter, setSelectedStoreFilter] = useState("All");

  // Modal State
  const [showModal, setShowModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);

  // Detail Drawer State
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  // Form State
  const [formData, setFormData] = useState({
    employeeCode: "",
    name: "",
    email: "",
    phone: "",
    department: "Sales",
    designation: "Sales Executive",
    dateOfJoining: new Date().toISOString().split("T")[0],
    roleId: "",
    role: "Cashier",
    storeId: "",
    status: "Active" as "Active" | "Inactive",
    address: "",
    emergencyContact: "",
    basicSalary: 18000,
  });

  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchEmployees();
  }, []);

  const fetchEmployees = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/employees");
      if (!res.ok) throw new Error("Failed to load employee list");
      const data = await res.json();
      setEmployees(data.employees || []);
      setStores(data.stores || []);
      setRoles(data.roles || []);
    } catch (err: any) {
      console.error("Error fetching employees:", err);
    } finally {
      setLoading(false);
    }
  };

  // Filter & Search Logic
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      const matchesSearch =
        !searchTerm ||
        emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.employeeCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.phone.includes(searchTerm) ||
        emp.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.designation.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesDept = selectedDept === "All" || emp.department === selectedDept;
      const matchesStatus = selectedStatus === "All" || emp.status === selectedStatus;
      const matchesStore = selectedStoreFilter === "All" || emp.storeId === selectedStoreFilter;

      return matchesSearch && matchesDept && matchesStatus && matchesStore;
    });
  }, [employees, searchTerm, selectedDept, selectedStatus, selectedStoreFilter]);

  // Statistics
  const stats = useMemo(() => {
    const total = employees.length;
    const active = employees.filter((e) => e.status === "Active").length;
    const inactive = employees.filter((e) => e.status === "Inactive").length;
    const depts = new Set(employees.map((e) => e.department)).size;
    return { total, active, inactive, depts };
  }, [employees]);

  const openAddModal = () => {
    setEditingEmployee(null);
    const nextSeq = employees.length + 1;
    const autoCode = `EMP-${String(nextSeq).padStart(4, "0")}`;
    const defaultStoreId = stores.length > 0 ? stores[0].id : "";
    const defaultRoleId = roles.length > 0 ? roles[0].id : "";

    setFormData({
      employeeCode: autoCode,
      name: "",
      email: "",
      phone: "",
      department: "Sales",
      designation: "Sales Executive",
      dateOfJoining: new Date().toISOString().split("T")[0],
      roleId: defaultRoleId,
      role: roles.length > 0 ? roles[0].name : "Cashier",
      storeId: defaultStoreId,
      status: "Active",
      address: "",
      emergencyContact: "",
      basicSalary: 18000,
    });
    setFormError("");
    setShowModal(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setFormData({
      employeeCode: emp.employeeCode,
      name: emp.name,
      email: emp.email,
      phone: emp.phone,
      department: emp.department || "Sales",
      designation: emp.designation || "Sales Executive",
      dateOfJoining: emp.dateOfJoining || new Date().toISOString().split("T")[0],
      roleId: emp.roleId || "",
      role: emp.role || "Cashier",
      storeId: emp.storeId || (stores.length > 0 ? stores[0].id : ""),
      status: emp.status,
      address: emp.address || "",
      emergencyContact: emp.emergencyContact || "",
      basicSalary: emp.basicSalary || 0,
    });
    setFormError("");
    setShowModal(true);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    // Client-side validations
    if (!formData.name.trim()) {
      setFormError("Employee Full Name is required.");
      return;
    }
    if (!formData.email.trim() || !formData.email.includes("@")) {
      setFormError("Valid email address is required.");
      return;
    }
    if (formData.phone && formData.phone.trim()) {
      const cleanPhone = formData.phone.replace(/\D/g, "");
      if (cleanPhone.length < 10) {
        setFormError("Mobile number must contain at least 10 digits.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const url = editingEmployee ? `/api/employees/${editingEmployee.id}` : "/api/employees";
      const method = editingEmployee ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const resJson = await res.json();

      if (!res.ok) {
        throw new Error(resJson.error || "Failed to save employee details");
      }

      setShowModal(false);
      await fetchEmployees();
    } catch (err: any) {
      setFormError(err.message || "An error occurred while saving employee.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (emp: Employee) => {
    const actionText = emp.status === "Active" ? "deactivate" : "reactivate";
    if (!confirm(`Are you sure you want to ${actionText} employee "${emp.name}" (${emp.employeeCode})?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/employees/${emp.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Failed to ${actionText} employee`);

      await fetchEmployees();
      if (selectedEmployee?.id === emp.id) {
        setSelectedEmployee((prev) => (prev ? { ...prev, status: data.status } : null));
      }
    } catch (err: any) {
      alert(err.message || "Failed to update employee status");
    }
  };

  return (
    <SidebarLayout title="Employee Management">
      <div className="bm-page">
        <PageHeader title={<>Employee Roles &amp; Directory</>} subtitle="Configure employee job designations, permission roles, and branch store assignments.">
          <button
            onClick={openAddModal}
            className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
          >
            <UserPlus size={12} /> Add New Employee
          </button>
        </PageHeader>
        <EmployeeModuleTabs />
        <div className="bm-page-body">
        


        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{stats.total}</b> total staff</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{stats.active}</b> active</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{stats.inactive}</b> inactive</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{stats.depts}</b> departments</span>
        </div>

        {/* Filter controls */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52">
            <input
              type="text"
              placeholder="Search by Employee ID, Name, Email, Mobile, or Designation..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          {stores.length > 1 && (
            <select
              value={selectedStoreFilter}
              onChange={(e) => setSelectedStoreFilter(e.target.value)}
              className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
            >
              <option value="All">All Stores / Branches</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active Only</option>
            <option value="Inactive">Inactive Only</option>
          </select>

          <button
            onClick={fetchEmployees}
            title="Refresh List"
            className="h-9 w-9 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 flex items-center justify-center transition-colors"
          >
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
          </button>

          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {filteredEmployees.length} / {employees.length} employees
          </span>
        </div>

        {/* Employee Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Employee</th>
                  <th className="py-2.5 text-left">Department &amp; Designation</th>
                  <th className="py-2.5 text-left">Permission Role</th>
                  <th className="py-2.5 text-left">Store</th>
                  <th className="py-2.5 text-center">Status</th>
                  <th className="py-2.5 text-center px-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                      Loading employee records...
                    </td>
                  </tr>
                ) : filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400 font-medium">
                      No employees found matching the specified search criteria.
                    </td>
                  </tr>
                ) : (
                  filteredEmployees.map((emp) => (
                    <tr key={emp.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                            {emp.name?.charAt(0) || "?"}
                          </div>
                          <div>
                            <p className="font-bold text-slate-900">{emp.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{emp.employeeCode} · {emp.email}</p>
                          </div>
                        </div>
                      </td>

                      <td className="py-2">
                        <span className="font-bold text-violet-700">{emp.department}</span>
                        <p className="text-[10.5px] text-slate-500 font-semibold mt-0.5">{emp.designation}</p>
                      </td>

                      <td className="py-2 text-slate-600 font-bold">{emp.role}</td>

                      <td className="py-2 text-slate-600 font-bold">{emp.storeName || "Main Store"}</td>

                      <td className="py-2 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black border ${emp.status === "Active" ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                          {emp.status}
                        </span>
                      </td>

                      <td className="py-2 text-center px-3">
                        <div className="flex items-center justify-center gap-2">
                          <div className="inline-flex gap-1">
                            <button onClick={() => setSelectedEmployee(emp)} title="View Profile" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                              <Eye size={12} />
                            </button>
                            <button onClick={() => openEditModal(emp)} title="Edit" className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors">
                              <Edit size={12} />
                            </button>
                          </div>
                          <button
                            onClick={() => handleToggleStatus(emp)}
                            className={`px-2 py-1 rounded-md text-white font-bold text-[9px] transition-all ${
                              emp.status === "Active" ? "bg-rose-600 hover:bg-rose-700" : "bg-violet-600 hover:bg-violet-700"
                            }`}
                          >
                            {emp.status === "Active" ? "Deactivate" : "Reactivate"}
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

        {/* MODAL: ADD / EDIT EMPLOYEE DETAILS & ROLES */}
        {showModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full border border-slate-200 overflow-hidden flex flex-col animate-in zoom-in-95 duration-150">
              <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center">
                <div>
                  <h3 className="font-extrabold text-base flex items-center gap-2">
                    <UserPlus size={18} className="text-emerald-400" />
                    {editingEmployee ? `Edit Employee Details: ${editingEmployee.name}` : "Add New Employee"}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Configure job designation, application permission role, and store branch assignment
                  </p>
                </div>
                <button
                  onClick={() => setShowModal(false)}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              <form onSubmit={handleSubmitForm} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
                {formError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded-xl flex items-center gap-2">
                    <AlertCircle size={16} className="shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Employee ID *</label>
                    <input
                      type="text"
                      value={formData.employeeCode}
                      onChange={(e) => setFormData({ ...formData, employeeCode: e.target.value })}
                      placeholder="e.g. EMP-0001"
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono font-bold bg-slate-50 focus:outline-none focus:border-violet-500"
                      required
                      disabled={!!editingEmployee}
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Full Name *</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Ramesh Kumar"
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Email Address (Login Account) *</label>
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="e.g. ramesh@billmaster.com"
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Mobile Number *</label>
                    <input
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="e.g. 9876543210"
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Department *</label>
                    <select
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      {DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Job Designation *</label>
                    <select
                      value={formData.designation}
                      onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      {DESIGNATIONS.map((desig) => (
                        <option key={desig} value={desig}>
                          {desig}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Permission Role *</label>
                    <select
                      value={formData.roleId || formData.role}
                      onChange={(e) => {
                        const val = e.target.value;
                        const matchedRole = roles.find((r) => r.id === val || r.name === val);
                        setFormData({
                          ...formData,
                          roleId: matchedRole?.id || val,
                          role: matchedRole?.name || val,
                        });
                      }}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      {roles.length > 0
                        ? roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))
                        : (
                          <>
                            <option value="Cashier">Cashier</option>
                            <option value="Manager">Manager</option>
                            <option value="Admin">Admin</option>
                            <option value="Staff">Staff</option>
                          </>
                        )}
                    </select>
                  </div>

                  {stores.length > 0 && (
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 uppercase">Store / Branch *</label>
                      <select
                        value={formData.storeId}
                        onChange={(e) => setFormData({ ...formData, storeId: e.target.value })}
                        className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                      >
                        {stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Date of Joining *</label>
                    <input
                      type="date"
                      value={formData.dateOfJoining}
                      onChange={(e) => setFormData({ ...formData, dateOfJoining: e.target.value })}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Basic Salary (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.basicSalary}
                      onChange={(e) => setFormData({ ...formData, basicSalary: parseFloat(e.target.value) || 0 })}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono font-bold focus:outline-none focus:border-violet-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-slate-700 uppercase">Employment Status</label>
                    <select
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                      className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-bold bg-white focus:outline-none focus:border-violet-500 cursor-pointer"
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Emergency Contact</label>
                  <input
                    type="text"
                    value={formData.emergencyContact}
                    onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                    placeholder="e.g. Spouse: +91 98765 00000"
                    className="mt-1 w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold focus:outline-none focus:border-violet-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-700 uppercase">Residential Address</label>
                  <textarea
                    rows={2}
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    placeholder="Enter complete residential address..."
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
                    {submitting ? "Saving..." : editingEmployee ? "Update Employee" : "Save Employee"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* DRAWER: VIEW EMPLOYEE DETAILS & LINKED APPLICATION USER ACCOUNT */}
        {selectedEmployee && (
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex justify-end">
            <div className="bg-white w-full max-w-md h-full shadow-2xl p-6 overflow-y-auto flex flex-col justify-between animate-in slide-in-from-right duration-200">
              <div className="space-y-6">
                <div className="flex justify-between items-start border-b border-slate-100 pb-4">
                  <div>
                    <span className="font-mono text-xs font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                      {selectedEmployee.employeeCode}
                    </span>
                    <h2 className="text-xl font-extrabold text-slate-900 mt-1">{selectedEmployee.name}</h2>
                    <p className="text-xs font-bold text-emerald-700">{selectedEmployee.designation}</p>
                  </div>
                  <button
                    onClick={() => setSelectedEmployee(null)}
                    className="text-slate-400 hover:text-slate-600 p-1"
                  >
                    <X size={20} />
                  </button>
                </div>

                <div className="space-y-4 text-xs font-semibold">
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
                    <p className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider">Employment Details</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Department</span>
                        <span className="text-slate-800 font-bold">{selectedEmployee.department}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Job Designation</span>
                        <span className="text-slate-800 font-bold">{selectedEmployee.designation}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Joining Date</span>
                        <span className="text-slate-800 font-bold">{selectedEmployee.dateOfJoining}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[10px]">Branch / Store</span>
                        <span className="text-slate-800 font-bold">{selectedEmployee.storeName || "Main Store"}</span>
                      </div>
                    </div>
                  </div>

                  {/* LINKED APPLICATION ACCOUNT RELATIONSHIP SECTION (SECTION 8) */}
                  <div className="p-3.5 bg-blue-50/60 rounded-xl border border-blue-100 space-y-2">
                    <div className="flex justify-between items-center">
                      <p className="text-blue-600 text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1">
                        <UserCheck size={12} /> Linked Login Account
                      </p>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${selectedEmployee.status === "Active" ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}`}>
                        {selectedEmployee.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-slate-900 font-bold flex items-center gap-1.5">
                        <Mail size={12} className="text-blue-500" /> {selectedEmployee.email}
                      </p>
                      <p className="text-slate-600 text-[11px] flex items-center gap-1.5">
                        <ShieldCheck size={12} className="text-blue-500" /> Permission Role: <b>{selectedEmployee.role}</b>
                      </p>
                      {selectedEmployee.lastLogin && (
                        <p className="text-slate-500 text-[10px] flex items-center gap-1.5 mt-1">
                          <Lock size={11} className="text-slate-400" /> Last Login: {new Date(selectedEmployee.lastLogin).toLocaleString("en-IN")}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
                    <p className="text-slate-400 text-[10px] font-extrabold uppercase tracking-wider">Contact Info</p>
                    <p className="text-slate-700 flex items-center gap-2">
                      <Phone size={14} className="text-slate-400" /> {selectedEmployee.phone || "Not provided"}
                    </p>
                    {selectedEmployee.address && (
                      <p className="text-slate-700 flex items-start gap-2">
                        <MapPin size={14} className="text-slate-400 shrink-0 mt-0.5" /> {selectedEmployee.address}
                      </p>
                    )}
                  </div>

                  {selectedEmployee.emergencyContact && (
                    <div className="p-3.5 bg-rose-50/50 rounded-xl border border-rose-100 space-y-1">
                      <p className="text-rose-500 text-[10px] font-extrabold uppercase tracking-wider">Emergency Contact</p>
                      <p className="text-slate-800 font-bold">{selectedEmployee.emergencyContact}</p>
                    </div>
                  )}

                  <div className="p-3.5 bg-emerald-50/50 rounded-xl border border-emerald-100 space-y-1">
                    <p className="text-emerald-700 text-[10px] font-extrabold uppercase tracking-wider">Basic Salary</p>
                    <p className="text-emerald-800 font-bold text-sm">
                      ₹{selectedEmployee.basicSalary.toLocaleString("en-IN")} / month
                    </p>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex gap-2">
                <button
                  onClick={() => {
                    const emp = selectedEmployee;
                    setSelectedEmployee(null);
                    openEditModal(emp);
                  }}
                  className="flex-1 py-2.5 bg-slate-900 text-white text-xs font-bold rounded-xl hover:bg-slate-800 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Edit size={14} /> Edit Employee Details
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
