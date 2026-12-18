import React from "react";
import POSPageClient from "./POSPageClient";
import { getInitialPOSData } from "@/lib/posDataLoader";

export const dynamic = "force-dynamic";

/**
 * Server Component POS Page.
 * Preloads all required POS data (user session, default warehouse, categories,
 * products, stock, and settings) in parallel on the server using Promise.all()
 * before rendering the page.
 */
export default async function POSPage() {
  const initialData = await getInitialPOSData();

  return <POSPageClient initialData={initialData} />;
}
