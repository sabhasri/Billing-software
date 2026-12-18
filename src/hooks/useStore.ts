"use client";

import { useStoreContext } from "@/context/StoreContext";

export function useStore() {
  const { store, loading, error, refreshStore, updateStore } = useStoreContext();

  return {
    store,
    loading,
    error,
    refresh: refreshStore,
    refreshStore,
    updateStore,
  };
}
