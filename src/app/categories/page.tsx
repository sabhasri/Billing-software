"use client";

import React, { useState, useEffect, useMemo } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import {
  FolderTree,
  Plus,
  Search,
  Edit2,
  Trash2,
  X,
  CheckCircle,
  AlertTriangle,
  Info,
  Layers,
  HelpCircle
} from "lucide-react";

interface Category {
  id: string;
  storeId: string;
  name: string;
  description: string;
  status: "Active" | "Inactive";
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

const TH = "sticky top-0 z-10 bg-white border-b border-slate-200 py-3 px-3.5 text-left whitespace-nowrap";
const ACT = "group relative p-1.5 rounded-lg text-slate-500 transition-colors cursor-pointer";
const TIP = "pointer-events-none absolute -top-8 right-0 z-20 hidden whitespace-nowrap rounded-md bg-[#1c2238] px-2 py-1 text-[11px] font-semibold text-white group-hover:block group-focus-visible:block";

export default function CategoriesPage() {
  return (
    <PermissionGuard permission="products.view">
      <CategoriesPageContent />
    </PermissionGuard>
  );
}

function CategoriesPageContent() {
  // Core Page State
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");

  // Toast Notification State
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<"success" | "error" | "info">("success");

  // Modal State
  const [activeModal, setActiveModal] = useState<"add" | "edit" | "delete" | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<Category | null>(null);

  // Form Field State
  const [catName, setCatName] = useState("");
  const [catDesc, setCatDesc] = useState("");
  const [catStatus, setCatStatus] = useState<"Active" | "Inactive">("Active");
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Trigger Toast Notification Helper
  const triggerToast = (msg: string, type: "success" | "error" | "info" = "success") => {
    setToastMessage(msg);
    setToastType(type);
    const timer = setTimeout(() => setToastMessage(null), 3000);
    return () => clearTimeout(timer);
  };

  // Fetch Categories from Database
  const fetchCategories = async (search = searchQuery, status = filterStatus) => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams();
      if (search) queryParams.append("search", search);
      if (status !== "All") queryParams.append("status", status);

      const res = await fetch(`/api/categories?${queryParams.toString()}`);
      if (!res.ok) {
        throw new Error("Failed to load category segments.");
      }
      const data = await res.json();
      setCategories(data);
    } catch (err: any) {
      triggerToast(err.message || "Could not fetch categories", "error");
    } finally {
      setLoading(false);
    }
  };

  // Initial Data Load
  useEffect(() => {
    fetchCategories();
  }, []);

  // Debounced/Triggered searches and filters
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    fetchCategories(val, filterStatus);
  };

  const handleStatusFilterChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setFilterStatus(val);
    fetchCategories(searchQuery, val);
  };

  // Stats calculation
  const stats = useMemo(() => {
    return {
      total: categories.length,
      active: categories.filter((c) => c.status === "Active").length,
      inactive: categories.filter((c) => c.status === "Inactive").length,
      totalLinkedProducts: categories.reduce((sum, c) => sum + c.productCount, 0),
    };
  }, [categories]);

  // Modal Open Handlers
  const openAddModal = () => {
    setCatName("");
    setCatDesc("");
    setCatStatus("Active");
    setFormError(null);
    setActiveModal("add");
  };

  const openEditModal = (cat: Category) => {
    setSelectedCategory(cat);
    setCatName(cat.name);
    setCatDesc(cat.description || "");
    setCatStatus(cat.status);
    setFormError(null);
    setActiveModal("edit");
  };

  const openDeleteModal = (cat: Category) => {
    setSelectedCategory(cat);
    setActiveModal("delete");
  };

  // Modal Close Helper
  const closeModal = () => {
    setActiveModal(null);
    setSelectedCategory(null);
    setFormError(null);
  };

  // Create Category Handler (POST)
  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) {
      setFormError("Category Name is required");
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName.trim(),
          description: catDesc.trim(),
          status: catStatus
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to create category");
      }

      triggerToast("Category created successfully.");
      closeModal();
      await fetchCategories();
    } catch (err: any) {
      setFormError(err.message || "Failed to create category");
      triggerToast(err.message || "Database write error", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Update Category Handler (PUT)
  const handleUpdateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCategory) return;
    if (!catName.trim()) {
      setFormError("Category Name is required");
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const res = await fetch(`/api/categories/${selectedCategory.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName.trim(),
          description: catDesc.trim(),
          status: catStatus
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update category");
      }

      triggerToast("Category updated successfully.");
      closeModal();
      await fetchCategories();
    } catch (err: any) {
      setFormError(err.message || "Failed to update category");
      triggerToast(err.message || "Database update error", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Category Handler (DELETE)
  const handleDeleteCategory = async () => {
    if (!selectedCategory) return;

    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/categories/${selectedCategory.id}`, {
        method: "DELETE"
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete category");
      }

      triggerToast("Category deleted successfully.");
      closeModal();
      await fetchCategories();
    } catch (err: any) {
      triggerToast(err.message || "Database deletion error", "error");
      closeModal();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title="Category Segments" subtitle={<>Manage classification folders, tags &amp; product segment metrics</>}>
          <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              PostgreSQL Active
            </span><button
              onClick={openAddModal}
              className="h-9 px-4 bg-brand hover:bg-brand-hover text-white rounded-[10px] text-[12.5px] font-semibold flex items-center gap-2 shadow-sm shadow-brand/30 transition-colors cursor-pointer"
            >
              <Plus size={15} />
              Add Category
            </button>
        </PageHeader>
        <div className="bm-page-body">
        
        {/* Toast alert banner */}
        {toastMessage && (
          <div className={`fixed bottom-6 right-6 z-50 text-xs font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border animate-in slide-in-from-bottom-5 ${
            toastType === "success" 
              ? "bg-emerald-50 text-emerald-800 border-emerald-100" 
              : toastType === "error" 
                ? "bg-rose-50 text-rose-800 border-rose-100" 
                : "bg-blue-50 text-blue-800 border-blue-100"
          }`}>
            {toastType === "success" && <CheckCircle className="text-emerald-600 stroke-[3]" size={15} />}
            {toastType === "error" && <AlertTriangle className="text-rose-600" size={15} />}
            {toastType === "info" && <Info className="text-blue-600" size={15} />}
            <span>{toastMessage}</span>
          </div>
        )}


        {/* ── Summary Cards ──────────────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Total Categories", value: stats.total, hint: "In this list", tone: "text-brand", icon: <FolderTree size={15} /> },
            { label: "Active", value: stats.active, hint: "In use", tone: "text-emerald-600", icon: <CheckCircle size={15} /> },
            { label: "Inactive", value: stats.inactive, hint: "Switched off", tone: "text-slate-500", icon: <Info size={15} /> },
            { label: "Products Linked", value: stats.totalLinkedProducts, hint: "In these categories", tone: "text-brand", icon: <Layers size={15} /> },
          ].map((c) => (
            <div key={c.label} className="rounded-[14px] border border-slate-200 bg-white p-2 shadow-xs">
              <div className="flex items-center gap-2 px-2 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <span className="text-slate-400">{c.icon}</span>
                {c.label}
              </div>
              <div className="rounded-[10px] bg-slate-50 px-3 py-2.5">
                <div className="text-[25px] leading-tight font-semibold text-[#1c2238]">{c.value}</div>
                <div className={`mt-2 text-[11px] font-semibold ${c.tone}`}>{c.hint}</div>
              </div>
            </div>
          ))}
        </div>

        {/* ── Search & Status ───────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[300px]">
            <Search className="absolute left-3 top-[11px] text-slate-400 pointer-events-none" size={14} />
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Search categories by name"
              aria-label="Search categories"
              className="w-full h-9 pl-9 pr-3 bg-white border border-slate-200 rounded-[10px] text-[12.5px] text-[#1c2238] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand"
            />
          </div>

          <div className="flex-1" />

          <div role="tablist" aria-label="Status filter" className="flex rounded-[10px] border border-slate-200 bg-white p-[3px]">
            {["All", "Active", "Inactive"].map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={filterStatus === s}
                onClick={() => {
                  setFilterStatus(s);
                  fetchCategories(searchQuery, s);
                }}
                className={`px-3.5 py-1 rounded-[7px] text-[12.5px] font-semibold transition-colors cursor-pointer ${
                  filterStatus === s ? "bg-brand/10 text-brand" : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* ── Category Data Table ────────────────────────────────────── */}
        <div className={`bg-white rounded-[14px] border border-slate-200 overflow-hidden transition-opacity ${loading && categories.length > 0 ? "opacity-60" : ""}`}>
          <div className="overflow-auto max-h-[65vh] min-h-[180px]">
            <table className="w-full text-left text-[12.5px] border-collapse">
              <thead>
                <tr className="text-[12px] font-semibold text-slate-500">
                  <th className={TH}>Category</th>
                  <th className={TH}>Description</th>
                  <th className={TH}>Status</th>
                  <th className={TH}>Linked products</th>
                  <th className={TH}>Created</th>
                  <th className={`${TH} !text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && categories.length === 0 ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <tr key={i} aria-busy="true">
                      <td colSpan={6} className="px-3.5 py-3">
                        <div className="h-8 rounded-lg bg-slate-100 animate-pulse" />
                      </td>
                    </tr>
                  ))
                ) : categories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-14">
                      <Layers className="mx-auto mb-2 text-slate-300" size={36} />
                      <p className="text-[13px] font-semibold text-slate-700">No categories found</p>
                      <p className="text-[12px] text-slate-500 mt-1">Click Add Category to create one.</p>
                    </td>
                  </tr>
                ) : (
                  categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/80 transition-colors">
                      {/* Name */}
                      <td className="px-3.5 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-[34px] h-[34px] rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                            <FolderTree size={15} />
                          </div>
                          <span className="font-semibold text-[#1c2238]">{cat.name}</span>
                        </div>
                      </td>

                      {/* Description */}
                      <td className="px-3.5 py-2.5 text-slate-500 max-w-xs truncate" title={cat.description}>
                        {cat.description || <span className="italic text-slate-300">No description</span>}
                      </td>

                      {/* Status */}
                      <td className="px-3.5 py-2.5">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold ${
                          cat.status === "Active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}>
                          <span className="w-1.5 h-1.5 rounded-full bg-current" />
                          {cat.status}
                        </span>
                      </td>

                      {/* Product Count */}
                      <td className="px-3.5 py-2.5">
                        <span className={`inline-block px-2.5 py-0.5 rounded-md text-[11.5px] font-semibold ${
                          cat.productCount > 0 ? "bg-brand/10 text-brand" : "bg-slate-50 text-slate-500"
                        }`}>
                          {cat.productCount} {cat.productCount === 1 ? "Product" : "Products"}
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className="px-3.5 py-2.5 text-slate-500 whitespace-nowrap">
                        {new Date(cat.createdAt).toLocaleDateString("en-IN", {
                          year: "numeric",
                          month: "short",
                          day: "numeric"
                        })}
                      </td>

                      {/* Actions */}
                      <td className="px-3.5 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            onClick={() => openEditModal(cat)}
                            aria-label="Edit category"
                            className={`${ACT} hover:bg-slate-100 hover:text-slate-800`}
                          >
                            <Edit2 size={15} />
                            <span className={TIP}>Edit category</span>
                          </button>
                          <button
                            onClick={() => openDeleteModal(cat)}
                            aria-label="Delete category"
                            className={`${ACT} hover:bg-rose-50 hover:text-rose-600`}
                          >
                            <Trash2 size={15} />
                            <span className={TIP}>Delete category</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-slate-200 text-[12px] font-medium text-slate-500">
            Showing {categories.length} {categories.length === 1 ? "category" : "categories"}
          </div>
        </div>

        {/* ── MODAL: ADD / EDIT CATEGORY FORM ────────────────────────── */}
        {(activeModal === "add" || activeModal === "edit") && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md border border-slate-100 flex flex-col p-6 animate-in zoom-in-95 duration-200 space-y-4">
              
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <FolderTree size={16} className="text-violet-500" />
                  <h3 className="font-extrabold text-sm text-slate-900 uppercase">
                    {activeModal === "add" ? "Create New Category" : "Edit Category"}
                  </h3>
                </div>
                <button onClick={closeModal} className="text-slate-400 hover:text-slate-600 transition-colors">
                  <X size={16} />
                </button>
              </div>

              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-lg text-xs font-bold flex items-center gap-2 animate-in fade-in duration-100">
                  <AlertTriangle size={14} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={activeModal === "add" ? handleCreateCategory : handleUpdateCategory} className="space-y-4 text-xs font-semibold text-slate-700">
                {/* Name */}
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Category Name *</label>
                  <input
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="e.g. Electrical, Paints, Hardware..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500"
                  />
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Description</label>
                  <textarea
                    rows={3}
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    placeholder="Provide a brief description of the items in this segment..."
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-violet-500"
                  />
                </div>

                {/* Status */}
                <div className="space-y-1">
                  <label className="text-[10px] font-extrabold uppercase text-slate-400">Status</label>
                  <select
                    value={catStatus}
                    onChange={(e) => setCatStatus(e.target.value as "Active" | "Inactive")}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:ring-1 focus:ring-violet-400"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                {/* Buttons */}
                <div className="flex gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={closeModal}
                    className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2 rounded-xl"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2 rounded-xl transition-all flex items-center justify-center gap-1.5"
                  >
                    {isSubmitting && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                    Save Category
                  </button>
                </div>
              </form>

            </div>
          </div>
        )}

        {/* ── MODAL: DELETE CONFIRMATION ─────────────────────────────── */}
        {activeModal === "delete" && selectedCategory && (
          <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-slate-100 flex flex-col p-6 animate-in zoom-in-95 duration-200 space-y-4">
              
              <div className="flex items-center gap-2 text-rose-600 border-b border-slate-100 pb-3">
                <AlertTriangle size={20} />
                <h3 className="font-extrabold text-sm uppercase">Delete Category Segment</h3>
              </div>

              <div className="text-xs font-semibold text-slate-600 space-y-3">
                {selectedCategory.productCount > 0 ? (
                  <>
                    <div className="p-3 bg-rose-50 border border-rose-100 text-rose-800 rounded-lg font-bold flex gap-2">
                      <HelpCircle size={16} className="shrink-0 mt-0.5" />
                      <div>
                        <p>Action Blocked</p>
                        <p className="font-semibold text-[10px] mt-1">
                          This category has <span className="font-black text-rose-950">{selectedCategory.productCount} product(s)</span> linked to it. You must reassign or delete these products before deleting this category.
                        </p>
                      </div>
                    </div>
                    <p className="text-[10px] text-slate-400">
                      To safeguard data integrity, PostgreSQL prevents removing categories referenced in the products catalog.
                    </p>
                  </>
                ) : (
                  <p>
                    Are you sure you want to delete the category <span className="font-black text-slate-900">"{selectedCategory.name}"</span>? This action is permanent and cannot be undone.
                  </p>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl"
                >
                  {selectedCategory.productCount > 0 ? "Close" : "Cancel"}
                </button>
                {selectedCategory.productCount === 0 && (
                  <button
                    onClick={handleDeleteCategory}
                    disabled={isSubmitting}
                    className="flex-1 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5"
                  >
                    {isSubmitting && <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>}
                    Delete
                  </button>
                )}
              </div>

            </div>
          </div>
        )}

        </div>
      </div>
    </SidebarLayout>
  );
}
