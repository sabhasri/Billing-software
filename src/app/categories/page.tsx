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
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border border-emerald-100 bg-emerald-50 text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              PostgreSQL Active
            </span><button
              onClick={openAddModal}
              className="px-3.5 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-[11.5px] font-black flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Plus size={14} />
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


        {/* ── Compact Stat Bar ────────────────────────────────────── */}
        <div className="bm-stats">
          <span className="font-semibold text-slate-500">
            <b className="text-[13px] text-slate-900">{stats.total}</b> total categories
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-emerald-600">
            <b className="text-[13px]">{stats.active}</b> active
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-slate-500">
            <b className="text-[13px] text-slate-500">{stats.inactive}</b> inactive
          </span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="font-semibold text-violet-600">
            <b className="text-[13px]">{stats.totalLinkedProducts}</b> catalog products linked
          </span>
        </div>

        {/* ── Search & Toolbar Action Area ───────────────────────────── */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 pointer-events-none">
              <Search size={14} />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              placeholder="Search categories by name..."
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>

          <select
            value={filterStatus}
            onChange={handleStatusFilterChange}
            className="py-2 px-2.5 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500 cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        {/* ── Category Data Table ────────────────────────────────────── */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 bg-slate-50/60">
            <p className="text-[11px] font-semibold text-slate-500">
              Showing <span className="text-slate-900 font-bold">{categories.length}</span> category segment(s)
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 font-extrabold uppercase tracking-wider text-[9px] bg-slate-50">
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center">Linked Products</th>
                  <th className="py-2.5 px-3">Created Date</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-slate-400 font-medium">
                      <div className="flex items-center justify-center gap-2">
                        <div className="w-4 h-4 border-2 border-violet-500 border-t-transparent rounded-full animate-spin"></div>
                        Fetching records from PostgreSQL...
                      </div>
                    </td>
                  </tr>
                ) : categories.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-16 text-slate-400 font-medium">
                      <Layers className="mx-auto mb-2 text-slate-300" size={32} />
                      No categories found. Click Add Category to create one.
                    </td>
                  </tr>
                ) : (
                  categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Name */}
                      <td className="py-2 px-3 font-bold text-slate-900">{cat.name}</td>

                      {/* Description */}
                      <td className="py-2 px-3 text-slate-500 max-w-xs truncate" title={cat.description}>
                        {cat.description || <span className="italic text-slate-300">No description</span>}
                      </td>

                      {/* Status */}
                      <td className="py-2 px-3 text-center">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-extrabold border ${
                          cat.status === "Active"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-100"
                            : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${cat.status === "Active" ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {cat.status}
                        </span>
                      </td>

                      {/* Product Count */}
                      <td className="py-2 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded-md font-extrabold text-[10.5px] ${
                          cat.productCount > 0
                            ? "bg-violet-100 text-violet-700"
                            : "bg-slate-50 text-slate-400 border border-slate-200/60"
                        }`}>
                          {cat.productCount} {cat.productCount === 1 ? "Product" : "Products"}
                        </span>
                      </td>

                      {/* Created Date */}
                      <td className="py-2 px-3 text-slate-500">
                        {new Date(cat.createdAt).toLocaleDateString("en-IN", {
                          year: "numeric",
                          month: "short",
                          day: "numeric"
                        })}
                      </td>

                      {/* Actions */}
                      <td className="py-2 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(cat)}
                            title="Edit Segment"
                            className="p-1 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => openDeleteModal(cat)}
                            title="Delete Segment"
                            className="p-1 rounded-md hover:bg-rose-50 text-slate-500 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 size={13} />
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
