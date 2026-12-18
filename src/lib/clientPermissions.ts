"use client";

/**
 * Client-side permission helper function for use in React components, hooks,
 * sidebar navigation, and buttons.
 *
 * This file MUST NOT import any server-side modules (next/headers, prisma, etc.)
 * It operates purely on the user object returned by useCurrentUser().
 */

/**
 * Check if a user object has a specific permission.
 * Format: "module.action" (e.g., "products.view", "inventory.create", "settings.manage")
 */
export function hasClientPermission(user: any, permissionStr: string): boolean {
  if (!user || !user.role) {
    return false;
  }

  const roleName = typeof user.role === "string" ? user.role : user.role?.name;

  // Admin has full access
  if (roleName === "Admin") {
    return true;
  }

  const permissions: any[] = user.permissions || user.role?.permissions || [];
  const parts = permissionStr.split(".");
  const moduleKey = (parts[0] || "").toLowerCase();
  const actionKey = (parts[1] || "view").toLowerCase();

  const matchedPerm = permissions.find((p: any) => {
    const cat = (p.category || "").toLowerCase();
    if (cat === moduleKey) return true;
    // Aliases
    if (moduleKey === "pos" && cat === "billing") return true;
    if (moduleKey === "billing" && cat === "billing") return true;
    if (moduleKey === "audit" && (cat === "settings" || cat === "reports")) return true;
    if ((moduleKey === "roles" || moduleKey === "users") && (cat === "roles" || cat === "settings")) return true;
    return false;
  });

  if (!matchedPerm) {
    return false;
  }

  switch (actionKey) {
    case "view":
      return !!matchedPerm.canView;
    case "create":
      return !!matchedPerm.canCreate;
    case "edit":
      return !!matchedPerm.canEdit;
    case "delete":
      return !!matchedPerm.canDelete;
    case "approve":
      return !!matchedPerm.canApprove;
    case "export":
      return !!matchedPerm.canExport;
    case "manage":
      return !!(matchedPerm.canView || matchedPerm.canEdit || matchedPerm.canCreate);
    default:
      return !!matchedPerm.canView;
  }
}
