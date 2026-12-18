import { prisma } from "@/lib/prisma";

export interface StoreData {
  id: string;
  name: string;
  logo: string | null;
  businessType: string;
  address: string;
  phone: string;
  email: string;
  gstNumber: string;
  panNumber: string;
  currency: string;
  timezone: string;
  financialYear: string;
  website: string;
}

export type UpdateStoreInput = {
  [K in keyof Omit<StoreData, "id">]?: StoreData[K] | null;
};

let cachedStoreData: StoreData | null = null;

export function getCachedStoreConfig(): (StoreData & { logoBase64?: string | null; financialYearStart?: string }) | null {
  if (!cachedStoreData) return null;
  return {
    ...cachedStoreData,
    logoBase64: cachedStoreData.logo,
    financialYearStart: cachedStoreData.financialYear,
  };
}

/**
 * Retrieves the single store source of truth from PostgreSQL using Prisma.
 * Automatically creates a default store if no record is found.
 */
export async function getStore(): Promise<StoreData> {
  let store = await prisma.store.findFirst();

  if (!store) {
    store = await prisma.store.create({
      data: {
        name: "BillMaster Enterprise POS",
        businessType: "Retail",
        address: "Sector 5, Rohini, Delhi",
        phone: "+91 98765 43210",
        email: "billing@billmaster.com",
        gstNumber: "07AAAAA0000A1Z5",
        panNumber: "AAAAA0000A",
        currency: "INR",
        timezone: "Asia/Kolkata",
        financialYear: "2025-2026",
        financialYearStart: "April",
        website: "https://billmaster.com",
        logo: null,
        logoBase64: null,
      },
    });
  }

  const result: StoreData = {
    id: store.id,
    name: store.name || "BillMaster Enterprise POS",
    logo: store.logo || store.logoBase64 || null,
    businessType: store.businessType || "Retail",
    address: store.address || "",
    phone: store.phone || "",
    email: store.email || "",
    gstNumber: store.gstNumber || "",
    panNumber: store.panNumber || "",
    currency: store.currency || "INR",
    timezone: store.timezone || "Asia/Kolkata",
    financialYear: store.financialYear || store.financialYearStart || "2025-2026",
    website: store.website || "",
  };

  cachedStoreData = result;
  return result;
}

/**
 * Updates store details in PostgreSQL via Prisma and returns the updated store payload.
 */
export async function updateStore(data: UpdateStoreInput): Promise<StoreData> {
  const currentStore = await prisma.store.findFirst();

  if (!currentStore) {
    await getStore();
    return updateStore(data);
  }

  const updated = await prisma.store.update({
    where: { id: currentStore.id },
    data: {
      ...(data.name !== undefined && data.name !== null && { name: data.name }),
      ...(data.businessType !== undefined && data.businessType !== null && { businessType: data.businessType }),
      ...(data.address !== undefined && data.address !== null && { address: data.address }),
      ...(data.phone !== undefined && data.phone !== null && { phone: data.phone }),
      ...(data.email !== undefined && data.email !== null && { email: data.email }),
      ...(data.gstNumber !== undefined && { gstNumber: data.gstNumber }),
      ...(data.panNumber !== undefined && { panNumber: data.panNumber }),
      ...(data.currency !== undefined && data.currency !== null && { currency: data.currency }),
      ...(data.timezone !== undefined && data.timezone !== null && { timezone: data.timezone }),
      ...(data.financialYear !== undefined && data.financialYear !== null && {
        financialYear: data.financialYear,
        financialYearStart: data.financialYear,
      }),
      ...(data.website !== undefined && { website: data.website }),
      ...(data.logo !== undefined && {
        logo: data.logo,
        logoBase64: data.logo,
      }),
    },
  });

  const result: StoreData = {
    id: updated.id,
    name: updated.name || "BillMaster Enterprise POS",
    logo: updated.logo || updated.logoBase64 || null,
    businessType: updated.businessType || "Retail",
    address: updated.address || "",
    phone: updated.phone || "",
    email: updated.email || "",
    gstNumber: updated.gstNumber || "",
    panNumber: updated.panNumber || "",
    currency: updated.currency || "INR",
    timezone: updated.timezone || "Asia/Kolkata",
    financialYear: updated.financialYear || updated.financialYearStart || "2025-2026",
    website: updated.website || "",
  };

  cachedStoreData = result;
  return result;
}

/**
 * Refreshes and returns the store configuration using Prisma.
 */
export async function refreshStore(): Promise<StoreData> {
  return getStore();
}
