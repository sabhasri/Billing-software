"use client";

import { useStore } from "./useStore";

export function useStoreConfig() {
  const { store, loading, error, refresh, updateStore } = useStore();

  return {
    store: store
      ? {
          id: store.id,
          name: store.name,
          businessType: store.businessType,
          address: store.address,
          phone: store.phone,
          email: store.email,
          gstNumber: store.gstNumber,
          panNumber: store.panNumber,
          currency: store.currency,
          timezone: store.timezone,
          financialYearStart: store.financialYear,
          financialYear: store.financialYear,
          website: store.website,
          logo: store.logo,
          logoBase64: store.logo,
          settings: {},
        }
      : null,
    loading,
    error,
    refreshStore: refresh,
    updateStore,
  };
}
