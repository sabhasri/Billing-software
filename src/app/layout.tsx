import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BillMaster - Retail Billing & Inventory Management System",
  description: "Enterprise-grade billing and inventory tracking for hardware, grocery, electrical, and retail stores.",
};

import { Providers } from "@/components/Providers";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
    >
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
