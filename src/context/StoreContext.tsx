"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useRouter, usePathname } from "next/navigation";
import { StoreData } from "@/lib/storeConfig";

interface StoreContextType {
  store: StoreData | null;
  loading: boolean;
  error: string | null;
  refreshStore: () => Promise<StoreData | null>;
  updateStore: (data: Partial<StoreData>) => Promise<StoreData>;
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

let inFlightFetch: Promise<StoreData | null> | null = null;

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const [store, setStore] = useState<StoreData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStore = useCallback(async (force = false): Promise<StoreData | null> => {
    const publicPages = ["/login", "/forgot-password", "/reset-password"];
    if (publicPages.includes(pathname)) {
      setStore(null);
      setLoading(false);
      return null;
    }

    if (inFlightFetch && !force) {
      return inFlightFetch;
    }

    inFlightFetch = (async () => {
      try {
        setError(null);

        const res = await fetch("/api/store", {
          cache: "no-store",
          credentials: "same-origin",
        });

        // Handle 401 Unauthorized session expired or invalid
        if (res.status === 401) {
          if (typeof window !== "undefined") {
            try {
              sessionStorage.removeItem("currentUser");
            } catch (e) {
              // Ignore storage errors
            }
          }
          setStore(null);

          if (!publicPages.includes(pathname)) {
            router.replace("/login");
          }
          return null;
        }

        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          const errMsg = errorData.message || errorData.error || `Failed to load store (status ${res.status})`;
          console.error("[StoreContext] API returned non-ok status:", res.status, errMsg);
          setError(errMsg);
          return null;
        }

        const data: StoreData = await res.json();
        setStore(data);
        return data;
      } catch (err: any) {
        if (err.name !== "AbortError" && !err.message?.includes("Failed to fetch")) {
          console.error("[StoreContext] Exception fetching store configuration:", err);
          setError(err.message || "Failed to load store configuration");
        }
        return null;
      } finally {
        setLoading(false);
        inFlightFetch = null;
      }
    })();

    return inFlightFetch;
  }, [pathname, router]);

  useEffect(() => {
    const publicPages = ["/login", "/forgot-password", "/reset-password"];
    // Only attempt to load store data when on protected application routes
    if (!publicPages.includes(pathname)) {
      fetchStore();
    } else {
      setLoading(false);
    }
  }, [fetchStore, pathname]);

  const refreshStore = useCallback(async (): Promise<StoreData | null> => {
    return fetchStore(true);
  }, [fetchStore]);

  const updateStoreState = useCallback(async (data: Partial<StoreData>): Promise<StoreData> => {
    const previousStore = store;
    
    // Optimistic update
    if (previousStore) {
      setStore({
        ...previousStore,
        ...data,
      });
    }

    try {
      const res = await fetch("/api/store", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });

      if (res.status === 401) {
        if (typeof window !== "undefined") {
          try {
            sessionStorage.removeItem("currentUser");
          } catch (e) {}
        }
        setStore(null);
        if (pathname !== "/login") {
          router.replace("/login");
        }
        throw new Error("Unauthorized session. Please log in again.");
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || errorData.message || "Failed to update store");
      }

      const updatedData: StoreData = await res.json();
      setStore(updatedData);
      return updatedData;
    } catch (err: any) {
      // Rollback UI on failure
      if (previousStore) {
        setStore(previousStore);
      }
      setError(err.message || "Store update failed");
      throw err;
    }
  }, [pathname, router, store]);

  return (
    <StoreContext.Provider
      value={{
        store,
        loading,
        error,
        refreshStore,
        updateStore: updateStoreState,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export function useStoreContext(): StoreContextType {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error("useStoreContext must be used within a StoreProvider");
  }
  return context;
}
