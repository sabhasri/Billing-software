"use client";

import React, { useState, useEffect } from "react";
import SidebarLayout from "@/components/SidebarLayout";
import PageHeader from "@/components/PageHeader";
import { PermissionGuard } from "@/components/PermissionGuard";
import { store, RolePermission, SecuritySettings, RoleAuditLog } from "@/lib/store";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  Shield,
  Lock,
  Unlock,
  Plus,
  Trash2,
  Copy,
  Check,
  X,
  Clock,
  Key,
  Save,
  AlertCircle,
  ShieldAlert,
  Info,
  CheckSquare,
  Activity,
  RefreshCw,
  Search
} from "lucide-react";

interface UserItem {
  id: string;
  name: string;
  role: string;
  email: string;
  status: "Active" | "Inactive";
  lastLogin: string;
}

const CATEGORIES = [
  "Billing",
  "Inventory",
  "Products",
  "Customers",
  "Suppliers",
  "Purchases",
  "Payroll",
  "Reports",
  "Settings"
] as const;

const ACTIONS = [
  "View",
  "Create",
  "Edit",
  "Delete",
  "Approve",
  "Export"
] as const;

export default function PermissionsPage() {
  return (
    <PermissionGuard permission="settings.manage">
      <PermissionsPageContent />
    </PermissionGuard>
  );
}

function PermissionsPageContent() {
  // Global Roles & Matrix state
  const [roles, setRoles] = useState<RolePermission[]>([]);

  const mapDbRoleToFrontend = (r: any): RolePermission => {
    const permRecord: Record<string, Record<string, boolean>> = {};
    CATEGORIES.forEach(cat => {
      permRecord[cat] = {
        View: false,
        Create: false,
        Edit: false,
        Delete: false,
        Approve: false,
        Export: false
      };
    });
    if (Array.isArray(r.permissions)) {
      r.permissions.forEach((p: any) => {
        if (permRecord[p.category]) {
          permRecord[p.category] = {
            View: p.canView,
            Create: p.canCreate,
            Edit: p.canEdit,
            Delete: p.canDelete,
            Approve: p.canApprove,
            Export: p.canExport
          };
        }
      });
    }
    return {
      id: r.id,
      role: r.name,
      isCustom: r.isCustom,
      permissions: permRecord
    } as any;
  };
  const [selectedRoleName, setSelectedRoleName] = useState<string>("Admin");
  
  // Custom Role creation
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [baseRoleName, setBaseRoleName] = useState("Cashier");

  // Users state
  const [users, setUsers] = useState<UserItem[]>([]);
  
  // Security settings state
  const [security, setSecurity] = useState<SecuritySettings>({
    sessionTimeout: 30,
    passwordPolicy: "Medium",
    requireCapital: true,
    requireNumber: true,
    requireSpecial: false,
    twoFactorEnabled: false
  });

  // Audit Logs state
  const [auditLogs, setAuditLogs] = useState<RoleAuditLog[]>([]);

  // Toast notifications
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<"success" | "info" | "error">("success");
  const { user: currentUser, refreshCurrentUser } = useCurrentUser();
  const [mounted, setMounted] = useState(false);

  // Chrome state (tabs + user table filters)
  const [activeTab, setActiveTab] = useState<"matrix" | "users" | "security" | "audit">("matrix");
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState("All");

  const fetchAuditLogs = async () => {
    try {
      const res = await fetch("/api/audit-logs");
      if (res.ok) {
        const data = await res.json();
        setAuditLogs(data.map((l: any) => ({
          id: l.id,
          timestamp: l.timestamp || l.createdAt,
          user: l.user,
          action: l.action,
          details: l.details
        })));
      }
    } catch (err) {
      console.error("Failed to fetch audit logs:", err);
    }
  };

  // Fetch data on mount
  useEffect(() => {
    setMounted(true);
    // Load roles from API
    const fetchRoles = async () => {
      try {
        const res = await fetch("/api/roles");
        if (res.ok) {
          const data = await res.json();
          if (data.length > 0) {
            const mapped = data.map(mapDbRoleToFrontend);
            setRoles(mapped);
            const hasAdmin = mapped.some((r: RolePermission) => r.role === "Admin");
            setSelectedRoleName(hasAdmin ? "Admin" : mapped[0].role);
            return;
          }
        }
      } catch (err) {
        console.error("Failed to fetch roles from database:", err);
      }
    };
    fetchRoles();

    // Load users from PostgreSQL
    const fetchUsers = async () => {
      try {
        const res = await fetch("/api/users");
        if (res.ok) {
          const data = await res.json();
          setUsers(data.map((u: any) => ({
            id: u.id,
            name: u.name,
            role: u.role || "Cashier",
            email: u.email,
            status: u.status,
            lastLogin: "—"
          })));
        }
      } catch (err) {
        console.error("Failed to fetch users:", err);
      }
    };
    fetchUsers();

    // Load Security configurations
    const savedSec = store.getSecuritySettings();
    setSecurity(savedSec);

    // Load Audits
    fetchAuditLogs();
  }, []);

  const triggerToast = (msg: string, type: "success" | "info" | "error" = "success") => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Helper to add audit log (no-op since backend API handles database logs)
  const logSecurityAction = (action: string, details: string) => {};

  // Selected Role Permission object
  const selectedRole = roles.find(r => r.role === selectedRoleName);

  // Toggle Matrix checkbox
  const handleMatrixToggle = (category: string, action: string) => {
    if (!selectedRole) return;
    
    // Prevent modification of Admin role (Admins always have full power to avoid lockouts)
    if (selectedRoleName === "Admin") {
      triggerToast("Admin permissions are locked for safety.", "error");
      return;
    }

    const updatedRoles = roles.map(r => {
      if (r.role === selectedRoleName) {
        const catPerms = { ...r.permissions[category] };
        catPerms[action] = !catPerms[action];
        return {
          ...r,
          permissions: {
            ...r.permissions,
            [category]: catPerms
          }
        };
      }
      return r;
    });

    setRoles(updatedRoles);
  };

  // Save current role matrix permissions
  const handleSavePermissions = async () => {
    if (!selectedRole) return;
    const roleId = (selectedRole as any).id;
    if (!roleId) return;

    const permissionsArray = Object.entries(selectedRole.permissions).map(([category, actions]) => ({
      category,
      canView: (actions as any).View || false,
      canCreate: (actions as any).Create || false,
      canEdit: (actions as any).Edit || false,
      canDelete: (actions as any).Delete || false,
      canApprove: (actions as any).Approve || false,
      canExport: (actions as any).Export || false
    }));

    try {
      const res = await fetch(`/api/roles/${roleId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ permissions: permissionsArray }),
      });
      if (!res.ok) {
        store.saveRolePermissions(roles);
      } else {
        triggerToast(`Permissions for "${selectedRoleName}" saved successfully!`);
        await fetchAuditLogs();
        // Invalidate user permission cache so sidebar/header refresh immediately
        await refreshCurrentUser();
      }
    } catch (err) {
      store.saveRolePermissions(roles);
    }
    logSecurityAction(
      "Update Permissions",
      `Modified matrix authorizations for role "${selectedRoleName}".`
    );
  };

  // Create custom role
  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newRoleName.trim();
    if (!cleanName) return;

    if (roles.some(r => r.role.toLowerCase() === cleanName.toLowerCase())) {
      triggerToast("A role with this name already exists.", "error");
      return;
    }

    const baseRole = roles.find(r => r.role === baseRoleName);
    const clonedPermissions = baseRole
      ? JSON.parse(JSON.stringify(baseRole.permissions))
      : CATEGORIES.reduce((acc, cat) => {
          acc[cat] = ACTIONS.reduce((actAcc, act) => {
            actAcc[act] = false;
            return actAcc;
          }, {} as Record<string, boolean>);
          return acc;
        }, {} as Record<string, Record<string, boolean>>);

    const permissionsArray = Object.entries(clonedPermissions).map(([category, actions]) => ({
      category,
      canView: (actions as any).View || false,
      canCreate: (actions as any).Create || false,
      canEdit: (actions as any).Edit || false,
      canDelete: (actions as any).Delete || false,
      canApprove: (actions as any).Approve || false,
      canExport: (actions as any).Export || false
    }));

    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName, permissions: permissionsArray }),
      });
      if (res.ok) {
        const newDbRole = await res.json();
        const newMappedRole = mapDbRoleToFrontend(newDbRole);
        setRoles(prev => [...prev, newMappedRole]);
        setSelectedRoleName(cleanName);
        logSecurityAction("Create Role", `Created custom role "${cleanName}" based on "${baseRoleName}".`);
        triggerToast(`Custom role "${cleanName}" registered!`);
        await fetchAuditLogs();
      } else {
        const err = await res.json();
        triggerToast(err.error || "Failed to create role", "error");
      }
    } catch (err: any) {
      triggerToast(err.message || "Failed to create role", "error");
    }
    setNewRoleName("");
    setShowRoleModal(false);
  };

  // Clone active role quickly
  const handleCloneActiveRole = async () => {
    if (!selectedRole) return;
    const name = `${selectedRoleName} Copy`;

    let cleanName = name;
    let counter = 1;
    while (roles.some(r => r.role.toLowerCase() === cleanName.toLowerCase())) {
      cleanName = `${name} (${counter})`;
      counter++;
    }

    const clonedPermissions = JSON.parse(JSON.stringify(selectedRole.permissions));
    const permissionsArray = Object.entries(clonedPermissions).map(([category, actions]) => ({
      category,
      canView: (actions as any).View || false,
      canCreate: (actions as any).Create || false,
      canEdit: (actions as any).Edit || false,
      canDelete: (actions as any).Delete || false,
      canApprove: (actions as any).Approve || false,
      canExport: (actions as any).Export || false
    }));

    try {
      const res = await fetch("/api/roles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName, permissions: permissionsArray }),
      });
      if (res.ok) {
        const newDbRole = await res.json();
        const newMappedRole = mapDbRoleToFrontend(newDbRole);
        setRoles(prev => [...prev, newMappedRole]);
        setSelectedRoleName(cleanName);
        logSecurityAction("Clone Role", `Cloned role "${selectedRoleName}" into "${cleanName}".`);
        triggerToast(`Cloned into "${cleanName}"!`);
        await fetchAuditLogs();
      }
    } catch (err: any) {
      console.error(err);
    }
  };

  // Delete custom role
  const handleDeleteRole = async (roleToDelete: string) => {
    const target = roles.find(r => r.role === roleToDelete);
    if (!target) return;
    if (!target.isCustom) {
      triggerToast("System default roles cannot be deleted.", "error");
      return;
    }

    if (confirm(`Are you sure you want to delete the custom role "${roleToDelete}"? Users assigned to this role will default to Cashier.`)) {
      try {
        const roleId = (target as any).id;
        if (roleId) {
          const res = await fetch(`/api/roles/${roleId}`, { method: "DELETE" });
          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || "Failed to delete role");
          }
        }

        const updatedRoles = roles.filter(r => r.role !== roleToDelete);
        setRoles(updatedRoles);

        const updatedUsers = users.map(u => {
          if (u.role === roleToDelete) return { ...u, role: "Cashier" };
          return u;
        });
        setUsers(updatedUsers);

        setSelectedRoleName("Admin");
        logSecurityAction("Delete Role", `Deleted custom role "${roleToDelete}"`);
        triggerToast(`Role "${roleToDelete}" deleted.`, "info");
        await fetchAuditLogs();
      } catch (err: any) {
        triggerToast(err.message || "Failed to delete role", "error");
      }
    }
  };

  // Change user role assignment
  const handleUserRoleChange = async (userId: string, newRole: string) => {
    try {
      const targetUser = users.find(u => u.id === userId);
      if (!targetUser) return;
      const res = await fetch(`/api/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: newRole
        })
      });
      if (!res.ok) {
        const err = await res.json();
        let errMsg = err.error || "Failed to update role";
        if (err.details) {
          const detailMsgs = Object.entries(err.details)
            .map(([field, errors]) => `${field}: ${(errors as string[]).join(", ")}`)
            .join("\n");
          errMsg = `${errMsg}\n${detailMsgs}`;
        }
        throw new Error(errMsg);
      }

      setUsers(prev => prev.map(u => u.id === userId ? { ...u, role: newRole } : u));
      logSecurityAction("Assign Role", `Re-assigned user "${targetUser.name}" from "${targetUser.role}" to "${newRole}".`);
      triggerToast(`User role updated successfully.`);
      await fetchAuditLogs();
    } catch (err: any) {
      triggerToast(err.message || "Failed to update role", "error");
    }
  };

  // Toggle user active status
  const handleUserStatusToggle = async (userId: string) => {
    try {
      const targetUser = users.find(u => u.id === userId);
      if (!targetUser) return;
      const nextStatus = targetUser.status === "Active" ? "Inactive" : "Active";
      const res = await fetch(`/api/users/${userId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus
        })
      });
      if (!res.ok) {
        const err = await res.json();
        let errMsg = err.error || "Failed to toggle status";
        if (err.details) {
          const detailMsgs = Object.entries(err.details)
            .map(([field, errors]) => `${field}: ${(errors as string[]).join(", ")}`)
            .join("\n");
          errMsg = `${errMsg}\n${detailMsgs}`;
        }
        throw new Error(errMsg);
      }

      setUsers(prev => prev.map(u => u.id === userId ? { ...u, status: nextStatus } : u));
      logSecurityAction("Update User Status", `Set user "${targetUser.name}" status to ${nextStatus}.`);
      triggerToast(`User status toggled.`);
      await fetchAuditLogs();
    } catch (err: any) {
      triggerToast(err.message || "Failed to update status", "error");
    }
  };

  // Save Security Settings
  const handleSaveSecurity = async (e: React.FormEvent) => {
    e.preventDefault();
    store.saveSecuritySettings(security);
    try {
      await fetch("/api/audit-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module: "Settings",
          action: "Update Security Policy",
          description: `Session timeout: ${security.sessionTimeout}m, policy: ${security.passwordPolicy}, 2FA: ${security.twoFactorEnabled ? "ON" : "OFF"}`
        }),
      });
      await fetchAuditLogs();
    } catch (err) {
      console.error("Failed to log security policy update:", err);
    }
    triggerToast("Security policies saved successfully!");
  };

  // Metrics calculations
  const totalUsersCount = users.length;
  const activeUsersCount = users.filter(u => u.status === "Active").length;
  const disabledUsersCount = totalUsersCount - activeUsersCount;

  // Calculate role distribution
  const roleDistribution = roles.map(r => {
    const count = users.filter(u => u.role === r.role).length;
    const percentage = totalUsersCount > 0 ? (count / totalUsersCount) * 100 : 0;
    return { name: r.role, count, percentage };
  });

  const filteredUsers = users.filter(u => {
    const term = userSearch.trim().toLowerCase();
    const matchesSearch = !term || u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term);
    const matchesRole = userRoleFilter === "All" || u.role === userRoleFilter;
    return matchesSearch && matchesRole;
  });

  if (!mounted) {
    return (
      <SidebarLayout>
        <div className="p-8 flex items-center justify-center h-64">
          <div className="flex flex-col items-center gap-3 text-slate-400">
            <RefreshCw size={28} className="animate-spin text-emerald-500" />
            <p className="text-sm font-semibold">Loading permissions data…</p>
          </div>
        </div>
      </SidebarLayout>
    );
  }

  return (
    <SidebarLayout>
      <div className="bm-page">
        <PageHeader title={<>Roles &amp; Permissions</>} subtitle="Configure access authorization matrices, custom user scopes, and security policies">
          <button
              onClick={handleCloneActiveRole}
              className="h-8 px-3 rounded-lg border border-slate-200 text-[11.5px] font-bold text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 bg-white"
            >
              <Copy size={12} className="text-slate-400" /> Clone Role
            </button><button
              onClick={handleSavePermissions}
              className="h-8 px-3 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700"
            >
              <Save size={12} /> Save Matrix
            </button><button
              onClick={() => setShowRoleModal(true)}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
            >
              <Plus size={12} /> New Role
            </button>
        </PageHeader>
        <div className="bm-page-body">
        

        {/* Global Toast */}
        {toastMessage && (
          <div className={`fixed bottom-6 right-6 z-50 text-xs font-bold px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 border animate-in slide-in-from-bottom-5 ${
            toastType === "success" 
              ? "bg-emerald-50 text-emerald-800 border-emerald-100" 
              : toastType === "error" 
                ? "bg-rose-50 text-rose-800 border-rose-100" 
                : "bg-blue-50 text-blue-800 border-blue-100"
          }`}>
            {toastType === "success" && <Check className="text-emerald-600 stroke-[3]" size={15} />}
            {toastType === "error" && <ShieldAlert className="text-rose-600" size={15} />}
            {toastType === "info" && <Info className="text-blue-600" size={15} />}
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Aggregate Stat Bar */}
        <div className="bm-stats">
          <span><b className="text-[13px] text-slate-900">{totalUsersCount}</b> total users</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-emerald-700"><b className="text-[13px]">{activeUsersCount}</b> active</span>
          <span className="w-px h-4 bg-slate-200" />
          <span className="text-rose-600"><b className="text-[13px]">{disabledUsersCount}</b> disabled</span>
          <span className="w-px h-4 bg-slate-200" />
          <span><b className="text-[13px] text-slate-900">{roles.length}</b> roles configured</span>
        </div>

        {/* Pill Tabs */}
        <div className="flex gap-1.5 flex-wrap">
          {[
            { key: "matrix", label: "Permission Matrix" },
            { key: "users", label: "User Access" },
            { key: "security", label: "Security Policy" },
            { key: "audit", label: "Audit Trail" },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key as any)}
              className={`px-3.5 py-1.5 rounded-lg text-[11.5px] font-bold transition-all ${
                activeTab === tab.key ? "bg-violet-600 text-white" : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* TAB: Permission Matrix */}
        {activeTab === "matrix" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          {/* Roles Selector Left Column */}
          <div className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-4 space-y-4 shadow-xs">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h3 className="text-[10px] font-extrabold uppercase text-slate-400 tracking-wider">Access Roles</h3>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setShowRoleModal(true)}
                  title="Create Custom Role"
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-violet-700 transition-colors"
                >
                  <Plus size={13} />
                </button>
                <button
                  onClick={handleCloneActiveRole}
                  title="Clone Selected Role"
                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-violet-700 transition-colors"
                >
                  <Copy size={13} />
                </button>
              </div>
            </div>

            <div className="space-y-1">
              {roles.map(r => {
                const isSelected = r.role === selectedRoleName;
                return (
                  <div
                    key={r.role}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[11.5px] font-bold transition-all ${
                      isSelected
                        ? "bg-violet-600 text-white"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <button
                      onClick={() => setSelectedRoleName(r.role)}
                      className="flex-1 text-left flex items-center gap-2 truncate cursor-pointer py-0.5"
                    >
                      {r.isCustom ? (
                        <Unlock size={12} className={isSelected ? "text-violet-200" : "text-slate-400"} />
                      ) : (
                        <Lock size={12} className={isSelected ? "text-violet-200" : "text-slate-400"} />
                      )}
                      <span className="truncate">{r.role}</span>
                    </button>
                    {r.isCustom && (
                      <button
                        onClick={() => handleDeleteRole(r.role)}
                        className={`p-1 hover:text-rose-500 rounded transition-colors ${
                          isSelected ? "text-violet-200 hover:text-white" : "text-slate-400"
                        }`}
                        title="Delete Role"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Role Distribution */}
            <div className="border-t border-slate-100 pt-3 space-y-1.5">
              <p className="text-[9px] uppercase font-extrabold text-slate-400 tracking-wider">Role Distribution</p>
              {roleDistribution.slice(0, 4).map(dist => (
                <div key={dist.name} className="space-y-0.5">
                  <div className="flex justify-between text-[9px] font-bold">
                    <span className="text-slate-600 truncate max-w-[100px]">{dist.name}</span>
                    <span className="text-slate-900">{dist.count} ({Math.round(dist.percentage)}%)</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-violet-600 rounded-full transition-all duration-500"
                      style={{ width: `${dist.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Matrix Grid Panel Right Column */}
          <div className="lg:col-span-9 bg-white border border-slate-200 rounded-xl p-6 space-y-6 shadow-xs">
            <div className="flex justify-between items-start border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-[13px] font-black text-slate-900 flex items-center gap-1.5">
                  Permissions Matrix: <span className="text-violet-700">{selectedRoleName}</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5 font-semibold">
                  {selectedRoleName === "Admin"
                    ? "System Admin role possesses all core capabilities by default. Permission adjustments are locked."
                    : `Define what actions users assigned to "${selectedRoleName}" can perform.`
                  }
                </p>
              </div>

              <button
                onClick={handleSavePermissions}
                className="h-8 px-3 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700"
              >
                <Save size={12} /> Save Permissions
              </button>
            </div>

            {/* Matrix Table */}
            {selectedRole && (
              <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-[11.5px] border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                        <th className="py-2.5 px-4 text-left w-1/4">Module Category</th>
                        {ACTIONS.map(act => (
                          <th key={act} className="py-2.5 text-center">{act}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                      {CATEGORIES.map(cat => {
                        const catPerms = selectedRole.permissions[cat] || {};
                        return (
                          <tr key={cat} className="hover:bg-slate-50/50 transition-colors">
                            <td className="py-3 px-4 font-bold text-slate-800">{cat}</td>
                            {ACTIONS.map(act => {
                              const isAllowed = catPerms[act] || false;
                              const isDisabled = selectedRoleName === "Admin";
                              return (
                                <td key={act} className="py-3 text-center">
                                  <label className="inline-flex items-center justify-center w-8 h-8 rounded-lg cursor-pointer hover:bg-slate-100/50 transition-all">
                                    <input
                                      type="checkbox"
                                      checked={isAllowed}
                                      disabled={isDisabled}
                                      onChange={() => handleMatrixToggle(cat, act)}
                                      className={`w-4 h-4 cursor-pointer accent-violet-600 border-slate-300 rounded focus:ring-violet-500 ${
                                        isDisabled ? "opacity-50 cursor-not-allowed" : ""
                                      }`}
                                    />
                                  </label>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Permission Preview */}
            <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h4 className="text-[11px] font-black text-slate-900 uppercase flex items-center gap-1.5">
                <CheckSquare size={13} className="text-violet-600" />
                Active Scope Preview (Module Authorization List)
              </h4>
              <div className="flex flex-wrap gap-2 text-[10px] font-extrabold">
                {selectedRole && CATEGORIES.map(cat => {
                  const activeActions = ACTIONS.filter(act => selectedRole.permissions[cat]?.[act]);
                  if (activeActions.length === 0) return null;
                  return (
                    <div key={cat} className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 flex flex-col gap-0.5 shadow-2xs">
                      <span className="text-slate-800">{cat}</span>
                      <span className="text-[9px] text-slate-400 font-semibold">{activeActions.join(", ")}</span>
                    </div>
                  );
                })}
                {selectedRole && CATEGORIES.every(cat => !ACTIONS.some(act => selectedRole.permissions[cat]?.[act])) && (
                  <p className="text-slate-400 text-[11px] font-medium py-1">No module rights allocated to this role.</p>
                )}
              </div>
            </div>

          </div>

        </div>
        )}

        {/* TAB: User Access */}
        {activeTab === "users" && (
        <>
        {/* Filter toolbar */}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-52">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or email..."
              value={userSearch}
              onChange={e => setUserSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-[11.5px] font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          </div>
          <select
            value={userRoleFilter}
            onChange={e => setUserRoleFilter(e.target.value)}
            className="h-9 bg-white border border-slate-200 rounded-lg px-3 text-[11.5px] font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-violet-500"
          >
            <option value="All">All Roles</option>
            {roles.map(r => (
              <option key={r.role} value={r.role}>{r.role}</option>
            ))}
          </select>
          <span className="ml-auto text-[11px] text-slate-400 font-semibold">
            {filteredUsers.length} / {users.length} users
          </span>
        </div>

        {/* User Table */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Personnel</th>
                  <th className="py-2.5 text-left">Last Login</th>
                  <th className="py-2.5 text-left">System Role</th>
                  <th className="py-2.5 text-center px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {filteredUsers.map(u => (
                  <tr key={u.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-md bg-violet-100 text-violet-700 font-extrabold text-[10px] flex items-center justify-center flex-shrink-0">
                          {u.name?.charAt(0) || "?"}
                        </div>
                        <div>
                          <p className="font-bold text-slate-900">{u.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 text-slate-500 font-semibold">{u.lastLogin || "—"}</td>
                    <td className="py-2">
                      <select
                        value={u.role}
                        onChange={e => handleUserRoleChange(u.id, e.target.value)}
                        className="bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-violet-500"
                      >
                        {roles.map(r => (
                          <option key={r.role} value={r.role}>
                            {r.role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 text-center px-3">
                      <button
                        onClick={() => handleUserStatusToggle(u.id)}
                        className={`px-2 py-1 rounded-md text-white font-bold text-[9px] transition-all ${
                          u.status === "Active" ? "bg-rose-600 hover:bg-rose-700" : "bg-violet-600 hover:bg-violet-700"
                        }`}
                      >
                        {u.status === "Active" ? "Disable" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400 font-medium">No users found matching the specified search criteria.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        </>
        )}

        {/* TAB: Security Policy */}
        {activeTab === "security" && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6 shadow-xs">
          <div className="flex justify-between items-center border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-[13px] font-black text-slate-900">System Security Policy</h3>
              <p className="text-[11px] text-slate-400 font-semibold mt-0.5">Establish corporate credentials policies, timeout restrictions, and 2FA constraints</p>
            </div>

            <button
              onClick={handleSaveSecurity}
              className="h-8 px-3.5 rounded-lg text-white text-[11.5px] font-bold flex items-center gap-1.5 transition-all bg-violet-600 hover:bg-violet-700 active:scale-95"
            >
              <Save size={12} /> Save Security Policies
            </button>
          </div>

          <form onSubmit={handleSaveSecurity} className="grid grid-cols-1 md:grid-cols-3 gap-6 text-[11.5px] font-semibold">
            
            {/* Timeout Slider */}
            <div className="space-y-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <label className="text-slate-800 block font-bold text-xs">Session Inactivity Timeout</label>
                <p className="text-[10px] text-slate-400 leading-normal mt-0.5">Logs users out automatically after a set span of keyboard inactivity.</p>
              </div>
              
              <div className="space-y-1">
                <input
                  type="range"
                  min="5"
                  max="120"
                  step="5"
                  value={security.sessionTimeout}
                  onChange={e => setSecurity({ ...security, sessionTimeout: parseInt(e.target.value) })}
                  className="w-full accent-slate-900 cursor-pointer h-1.5 bg-slate-200 rounded-lg appearance-none"
                />
                <div className="flex justify-between text-[10px] text-slate-500 font-bold">
                  <span>5 mins</span>
                  <span className="text-slate-900 bg-white border border-slate-200 px-1.5 py-0.5 rounded shadow-2xs font-black">
                    {security.sessionTimeout} Minutes
                  </span>
                  <span>120 mins</span>
                </div>
              </div>
            </div>

            {/* Password Policy */}
            <div className="space-y-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div>
                <label className="text-slate-800 block font-bold text-xs">Password Strength Policy</label>
                <p className="text-[10px] text-slate-400 leading-normal mt-0.5">Sets characters complexity rules for cashier password resets.</p>
              </div>
              
              <div className="space-y-2">
                <select
                  value={security.passwordPolicy}
                  onChange={e => setSecurity({ ...security, passwordPolicy: e.target.value as any })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none"
                >
                  <option value="Low">Low Complexity (6+ Characters)</option>
                  <option value="Medium">Medium Complexity (8+ Characters, Alphanumeric)</option>
                  <option value="High">High Complexity (10+ Characters, Special/Symbol)</option>
                </select>

                <div className="space-y-1.5 border-t border-slate-200/60 pt-2 text-[10px] text-slate-500 font-semibold">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={security.requireCapital}
                      onChange={e => setSecurity({ ...security, requireCapital: e.target.checked })}
                      className="rounded accent-slate-900"
                    />
                    Require Capitalized Letters
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={security.requireNumber}
                      onChange={e => setSecurity({ ...security, requireNumber: e.target.checked })}
                      className="rounded accent-slate-900"
                    />
                    Require Numbers (0-9)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={security.requireSpecial}
                      onChange={e => setSecurity({ ...security, requireSpecial: e.target.checked })}
                      className="rounded accent-slate-900"
                    />
                    Require Special Character Symbols (@, #, $, etc.)
                  </label>
                </div>
              </div>
            </div>

            {/* MFA Security */}
            <div className="space-y-3 p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between">
              <div>
                <label className="text-slate-800 block font-bold text-xs">Two-Factor Authentication (2FA)</label>
                <p className="text-[10px] text-slate-400 leading-normal mt-0.5">
                  Enforces secondary authentication checks (SMS/OTP) upon user POS dashboard log-ins.
                </p>
              </div>

              <div className="flex items-center justify-between pt-2">
                <span className="text-[10px] font-black text-slate-600 uppercase">MFA Status</span>
                <button
                  type="button"
                  onClick={() => setSecurity({ ...security, twoFactorEnabled: !security.twoFactorEnabled })}
                  className={`w-11 h-6 rounded-full p-1 transition-all ${security.twoFactorEnabled ? "bg-emerald-500" : "bg-slate-300"}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white transition-all ${security.twoFactorEnabled ? "translate-x-5" : "translate-x-0"}`}></div>
                </button>
              </div>
            </div>

          </form>
        </div>
        )}

        {/* TAB: Audit Trail */}
        {activeTab === "audit" && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-1.5">
            <Activity className="text-violet-600" size={13} />
            <h3 className="text-[11px] font-black text-slate-900 uppercase tracking-wider">Role &amp; Permissions Security Audit Logs</h3>
          </div>

          <div className="overflow-x-auto max-h-[28rem] overflow-y-auto">
            <table className="w-full text-[11.5px] border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[9px] font-extrabold uppercase text-slate-400 tracking-wider bg-slate-50/70">
                  <th className="py-2.5 px-3 text-left">Timestamp</th>
                  <th className="py-2.5 text-left">User</th>
                  <th className="py-2.5 text-left">Action</th>
                  <th className="py-2.5 px-3 text-left">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50 font-semibold text-slate-700">
                {auditLogs.map(log => (
                  <tr key={log.id} className="hover:bg-slate-50/50 transition-colors">
                    <td className="py-2 px-3 font-mono text-[10px] text-slate-400 whitespace-nowrap">{log.timestamp}</td>
                    <td className="py-2 font-bold text-slate-800">{log.user}</td>
                    <td className="py-2">
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black border bg-violet-50 border-violet-200 text-violet-700">
                        {log.action}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-600 truncate max-w-md font-medium" title={log.details}>
                      {log.details}
                    </td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-slate-400 font-medium">No administrative audit entries found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        )}

        </div>
      </div>

      {/* MODAL: CREATE CUSTOM ROLE */}
      {showRoleModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm border border-slate-100 animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 rounded-t-2xl">
              <h3 className="font-black text-sm text-slate-900">Create Custom Role</h3>
              <button onClick={() => setShowRoleModal(false)} className="p-1 hover:bg-slate-200 rounded-lg text-slate-400">
                <X size={15} />
              </button>
            </div>
            
            <form onSubmit={handleCreateRole} className="p-6 space-y-4 text-xs font-sans">
              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Custom Role Name *</label>
                <input
                  required
                  type="text"
                  value={newRoleName}
                  onChange={e => setNewRoleName(e.target.value)}
                  placeholder="e.g. Sales Associate"
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-slate-500 text-slate-900 font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-extrabold uppercase text-slate-400">Base Permissions Template (Clone From)</label>
                <select
                  value={baseRoleName}
                  onChange={e => setBaseRoleName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none"
                >
                  {roles.map(r => (
                    <option key={r.role} value={r.role}>
                      {r.role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRoleModal(false)}
                  className="flex-1 border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs py-2.5 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs py-2.5 rounded-xl"
                >
                  Create Role
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </SidebarLayout>
  );
}
