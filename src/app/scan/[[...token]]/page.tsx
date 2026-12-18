// The page a phone opens (from the QR code on the POS) to work as a wireless barcode scanner.
import type { Metadata } from "next";
import ScannerPageClient from "./ScannerPageClient";

export const metadata: Metadata = { title: "BillMaster Scanner" };

export default async function ScannerPage({ params }: { params: Promise<{ token?: string[] }> }) {
  const { token } = await params;
  return <ScannerPageClient token={token?.[0] ?? null} />;
}
