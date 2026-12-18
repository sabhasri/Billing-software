"use client";

import { useState, useEffect, useCallback } from "react";
import { hasClientPermission } from "@/lib/clientPermissions";

// In-memory cache for the active fetch promise and user data
let cachedUser: any = null;
let fetchPromise: Promise<any> | null = null;
const listeners = new Set<() => void>();

const notifyListeners = () => {
  listeners.forEach(listener => listener());
};

export function clearUserCache() {
  cachedUser = null;
  fetchPromise = null;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem("currentUser");
    } catch (e) {
      // Ignore storage errors
    }
  }
  notifyListeners();
}

export function useCurrentUser() {
  const [user, setUser] = useState<any>(cachedUser);
  const [loading, setLoading] = useState<boolean>(!cachedUser);
  const [error, setError] = useState<Error | null>(null);

  // Subscribe to changes in in-memory cachedUser
  useEffect(() => {
    const handleUpdate = () => {
      setUser(cachedUser);
      setLoading(false);
    };
    listeners.add(handleUpdate);
    return () => {
      listeners.delete(handleUpdate);
    };
  }, []);

  const fetchUser = useCallback(async (forceRefresh = false) => {
    if (!forceRefresh && cachedUser) {
      setUser(cachedUser);
      setLoading(false);
      return cachedUser;
    }

    if (fetchPromise && !forceRefresh) {
      try {
        const data = await fetchPromise;
        setUser(data);
        setLoading(false);
        return data;
      } catch (err: any) {
        setError(err);
        setLoading(false);
        return null;
      }
    }

    setLoading(true);
    setError(null);

    fetchPromise = (async () => {
      try {
        const res = await fetch("/api/users/current", {
          cache: "no-store",
          credentials: "same-origin",
        });

        if (res.status === 401) {
          // The session has ended. Clear the old cookies first, or the sign-in page would
          // send us straight back here, then ask the user to sign in again.
          const path = window.location.pathname;
          const publicPage = ["/login", "/forgot-password", "/reset-password", "/invoice"].some(p => path.startsWith(p));
          if (!publicPage) {
            await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
            window.location.href = "/login";
          }
          return null;
        }

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg = errData.error || errData.message || `Failed to fetch user (status ${res.status})`;
          throw new Error(errMsg);
        }

        const data = await res.json();
        return data;
      } catch (err: any) {
        if (err.name === "AbortError") {
          return null;
        }
        throw err;
      }
    })();

    try {
      const data = await fetchPromise;
      cachedUser = data;
      setUser(data);
      setLoading(false);
      notifyListeners();
      return data;
    } catch (err: any) {
      if (err.name !== "AbortError" && !err.message?.includes("Failed to fetch")) {
        console.error("[useCurrentUser] Server error fetching current user session:", err);
      }
      cachedUser = null;
      setUser(null);
      setError(err);
      setLoading(false);
      notifyListeners();
      return null;
    } finally {
      fetchPromise = null;
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  const refreshCurrentUser = useCallback(async () => {
    clearUserCache();
    return fetchUser(true);
  }, [fetchUser]);

  /**
   * Check if the current user has a specific permission.
   * Format: "module.action" (e.g., "products.view", "inventory.create")
   */
  const can = useCallback((permission: string): boolean => {
    if (!user) return false;
    return hasClientPermission(user, permission);
  }, [user]);

  return {
    user,
    loading,
    error,
    refreshCurrentUser,
    /** Check permission: can("products.view"), can("inventory.edit") */
    can,
  };
}
