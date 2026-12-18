"use client";

import React from "react";
import { ShieldOff, Lock } from "lucide-react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { hasClientPermission } from "@/lib/clientPermissions";

interface PermissionGuardProps {
  /** Permission string like "products.view", "inventory.edit", "settings.manage" */
  permission: string;
  children: React.ReactNode;
  /** Optional: render a loading skeleton instead of nothing while checking */
  loadingFallback?: React.ReactNode;
}

/**
 * Wraps a page or section and shows a 403 Access Denied screen
 * if the authenticated user does not have the required permission.
 */
export function PermissionGuard({ permission, children, loadingFallback }: PermissionGuardProps) {
  const { user, loading } = useCurrentUser();

  if (loading) {
    return (
      <>{loadingFallback ?? (
        <div className="flex items-center justify-center h-64">
          <div className="w-6 h-6 border-2 border-slate-300 border-t-brand rounded-full animate-spin" />
        </div>
      )}</>
    );
  }

  if (!user) {
    // Not authenticated — middleware should redirect, but guard against race
    return null;
  }

  const allowed = hasClientPermission(user, permission);

  if (!allowed) {
    return <AccessDenied permission={permission} userRole={user.role?.name || "Unknown"} />;
  }

  return <>{children}</>;
}

function AccessDenied({ permission, userRole }: { permission: string; userRole: string }) {
  const [module, action] = permission.split(".");
  return (
    <div className="flex items-center justify-center min-h-[60vh] p-8">
      <div className="text-center max-w-md">
        <div className="w-20 h-20 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center mx-auto mb-6">
          <ShieldOff size={36} className="text-rose-400" />
        </div>
        <div className="inline-flex items-center gap-1.5 bg-rose-50 border border-rose-100 text-rose-700 text-xs font-bold px-3 py-1.5 rounded-full mb-4">
          <Lock size={11} />
          HTTP 403 — Access Denied
        </div>
        <h1 className="text-2xl font-black text-slate-900 mb-2 capitalize">
          {module} Access Restricted
        </h1>
        <p className="text-slate-500 text-sm leading-relaxed mb-6">
          Your current role <span className="font-bold text-slate-700">"{userRole}"</span> does not
          have permission to <span className="font-semibold text-slate-700 capitalize">{action || "view"}</span> this
          module. Please contact your administrator to request access.
        </p>
        <div className="text-xs bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-400 font-mono">
          Required: <span className="text-slate-700 font-bold">{permission}</span>
        </div>
      </div>
    </div>
  );
}

/**
 * Conditionally renders a button or action element based on permission.
 * Returns null (hidden) if user lacks permission.
 */
export function CanDo({ permission, children }: { permission: string; children: React.ReactNode }) {
  const { user } = useCurrentUser();
  if (!user) return null;
  if (!hasClientPermission(user, permission)) return null;
  return <>{children}</>;
}
