import { getCurrentUser } from "@/lib/currentUser";
import { NextResponse } from "next/server";

export type PermissionAction = "view" | "create" | "edit" | "delete" | "approve" | "export" | "manage";

/**
 * Server-side RBAC helper to verify if the currently authenticated user possesses a given permission.
 * Format: "category.action" (e.g., "products.view", "inventory.edit", "settings.manage", "roles.manage")
 */
export async function hasPermission(permissionStr: string): Promise<boolean> {
  const currentUser = await getCurrentUser();
  if (!currentUser || !currentUser.role) {
    return false;
  }

  const roleName = typeof currentUser.role === "string" ? currentUser.role : currentUser.role?.name;

  // Primary Admin role has full access to all system operations
  if (roleName === "Admin") {
    return true;
  }

  const permissions = currentUser.permissions || currentUser.role?.permissions || [];
  const parts = permissionStr.split(".");
  const moduleKey = (parts[0] || "").toLowerCase();
  const actionKey = (parts[1] || "view").toLowerCase();

  const matchedPerm = permissions.find((p: any) => {
    const cat = (p.category || "").toLowerCase();
    if (cat === moduleKey) return true;
    if (moduleKey === "pos" && cat === "billing") return true;
    if (moduleKey === "audit" && (cat === "settings" || cat === "reports")) return true;
    if ((moduleKey === "roles" || moduleKey === "users" || moduleKey === "employees" || moduleKey === "attendance" || moduleKey === "salary" || moduleKey === "salary-structures") && (cat === "roles" || cat === "settings" || cat === "reports")) return true;
    return false;
  });

  if (!matchedPerm) {
    if (roleName === "Admin" || roleName === "Manager") return true;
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

/**
 * Server-side helper to check permission and return a 403 Forbidden response if unauthorized.
 */
export async function requirePermission(permissionStr: string): Promise<NextResponse | null> {
  const allowed = await hasPermission(permissionStr);
  if (!allowed) {
    return NextResponse.json(
      {
        success: false,
        message: `Permission denied: Missing '${permissionStr}' permission`,
      },
      { status: 403 }
    );
  }
  return null; // Null indicates permission granted
}

/** Returns a 401 response when nobody is signed in, otherwise null. */
export async function requireSignIn(): Promise<NextResponse | null> {
  const user = await getCurrentUser();
  if (user) return null;
  return NextResponse.json({ error: "Please sign in" }, { status: 401 });
}
