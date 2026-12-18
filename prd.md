# Product Requirements Document (PRD)

## Project Name: BillMaster
**Version:** 1.0.0  
**Date:** June 19, 2026  
**Status:** Draft  
**Author:** Antigravity AI  

---

## 1. Project Overview

### 1.1 Introduction
BillMaster is a desktop-first, cloud-synced Retail Billing & Inventory Management System. It is designed to modernize and simplify retail operations for small-to-medium enterprises (SMEs) such as hardware stores, electrical shops, paint stores, grocery shops, mobile stores, and stationery outlets. 

Small retailers face challenges with slow billing checkout times, manual stock reconciliation, tax compliance (e.g., GST), and lack of insights into customer purchase history and business profitability. BillMaster addresses these issues by offering a lightning-fast, keyboard-driven POS (Point of Sale) billing interface coupled with an automated inventory control system that works seamlessly offline.

### 1.2 Problem Statement
Traditional retail management systems are often:
- **Internet-dependent:** Cloud-only solutions halt checkouts if the shop's internet goes down.
- **Complex UI/UX:** Built with cluttered legacy interfaces that require extensive training.
- **Not Keyboard-optimized:** Cashiers have to repeatedly toggle between keyboard and mouse, slowing down lines.
- **Lacking Niche Workflows:** General-purpose POS apps do not support specific retail needs such as batch tracking (expiry dates for groceries), serial number tracking (electronics/mobiles), tinting/paint formula cataloging (paints), or measurement conversions (box to feet/meters for hardware/electrical).

### 1.3 Value Proposition
BillMaster delivers a high-speed, offline-first billing client that guarantees **100% checkout uptime**. It features an elegant, modern UI optimized for barcode scanner/keyboard shortcuts, automated stock adjustments, tax reporting, and a built-in digital ledger (Khata) to track customer credit.

---

## 2. Business Goals & Objectives

1. **Reduce Checkout Time:** Enable cashiers to scan, invoice, and print a receipt in under 5 seconds (target: average checkout < 10 seconds per customer).
2. **Eliminate Inventory Shrinkage:** Keep real-time tracking of item stocks, alerts for low stock, and supplier purchasing cycles to reduce stockouts and expired items.
3. **Simplify Tax & Compliance:** Automatically calculate multi-tier taxes (e.g., GST, VAT) and generate exportable tax compliance reports.
4. **Empower Credit Ledger (Khata) Management:** Minimize bad debts for local shops by tracking customer credit balances and sending automated payment reminders.
5. **Offline Resiliency:** Zero loss of operations during internet outages, with background automatic synchronization to the cloud once connectivity is restored.

---

## 3. Target Users & Store Niches

| Store Type | Key Unique Need | BillMaster Solution |
| :--- | :--- | :--- |
| **Hardware & Electrical** | Variable units of measure (e.g., boxes, pieces, meters, feet) | Dynamic unit converter and fractional inventory tracking |
| **Paint Stores** | Mixing paint codes, base/colorant tracking | Custom formula notes attachment for invoice items |
| **Grocery Stores** | Expiry dates, barcode weights, batch tracking | Batch & Expiry alerts, integrated weighing scale API |
| **Mobile Shops** | Serial numbers & IMEI tracking | Unique serial/IMEI field per item at billing |
| **Stationery Stores** | High volume of low-cost items, loose sheets | Quick-billing hotkeys, bundle/package setup |

---

## 4. User Roles & Access Control (RBAC)

The system enforces role-based access control to protect sensitive business data (such as profit margins and supplier pricing):

```mermaid
graph TD
    Admin[Admin/Owner] --> FullAccess[Full Access: Reports, Inventory, Billing, Settings, Employees]
    Manager[Inventory Manager] --> StockAccess[Stock Management, Purchase Orders, Suppliers]
    Cashier[Cashier/Billing Clerk] --> BillingAccess[Billing Screen, Sales Return, Day Closing Summary]
```

### 4.1 Admin (Owner)
- Full system configuration (taxes, store info, print formats).
- Access to financial analytics, margins, and profit/loss reports.
- User management (create/edit Manager and Cashier accounts).
- Manual inventory override.

### 4.2 Inventory Manager
- View, add, update, and delete products.
- Create Purchase Orders (POs) and register stock intake.
- Manage vendor profiles and supplier ledgers.
- View low stock reports.

### 4.3 Cashier
- Access to billing POS screen.
- Process sales returns/exchanges (with manager approval option).
- View only day-end sales summaries (no access to overall profit/loss).
- Add new customer profiles during checkout.

---

## 5. Scope of MVP Features

The Minimum Viable Product (MVP) concentrates on core billing speed, simple inventory, customer credit, and basic reporting.

```mermaid
mindmap
  root((BillMaster MVP))
    Billing POS
      Keyboard Shortcuts
      Barcode Scanning
      Thermal & A4 Print
      GST / Tax Calculations
    Inventory
      Real-time Stock Count
      Low Stock Alerts
      Import/Export CSV
      Barcode Generator
    Customer Ledger
      Khata / Credit Book
      Profile & History
      Loyalty Points
    Vendor & Purchase
      Supplier Profiles
      Purchase Inward
      Accounts Payable
    Reports
      Daily Sales GST
      Best-selling Items
```

### 5.1 Billing & POS (Point of Sale)
- **Fast Search:** Find items instantaneously by scanning barcodes, entering SKU, or typing the name.
- **Dual Invoice Formats:** Generate and print bills in standard A4/A5 layouts or thermal roll format (3-inch / 80mm).
- **Tax Calculation:** Handle CGST/SGST/IGST, custom tax slabs (0%, 5%, 12%, 18%, 28%), or tax-inclusive pricing.
- **Payment Modes:** Support Cash, UPI/QR, Card, and Store Credit (Khata).
- **Draft Bills:** Hold current cart to bill a different customer, then retrieve the draft.

### 5.2 Inventory & Stock Management
- **Product Catalog:** Manage item names, SKU/Barcodes, category, cost price, selling price, and tax rates.
- **Bulk Operations:** Import existing stock from Excel/CSV templates; export stock reports.
- **Stock Movements:** Automatically deduct inventory on sales and credit it on purchases or returns.
- **Low Stock Notifications:** Visual warnings on the dashboard when items fall below their defined minimum threshold.

### 5.3 Customer Management & Credit Ledger (Khata)
- **Customer Profiles:** Store name, phone number, email, and outstanding balance.
- **Credit Ledger (Khata):** Allow trusted customers to buy on credit. Log repayments and show cumulative outstanding balance.
- **Purchase History:** Look up previous invoices for any customer.

### 5.4 Vendor & Purchase Management
- **Supplier Database:** Catalog suppliers, contact info, and payment records.
- **Purchase Logs:** Inward stock registry to record purchase prices (updates Average Cost Price dynamically) and update stock counts.

### 5.5 Reports & Analytics
- **Sales Dashboard:** Real-time counters for Today’s Sales, Today's Profit, Total Bills, and Credit Issued.
- **Tax Report:** Simple summary showing tax collected (Output tax) vs. tax paid on purchases (Input tax).
- **Product Performance:** Top 10 items by sales volume and revenue.

---

## 6. Functional Requirements (Deep Dive)

### 6.1 Billing Workflow
1. Cashier opens the billing screen (Focus is automatically on the "Scan/Search Item" input).
2. Cashier scans barcode or types name. Pressing `Enter` adds the item with a default quantity of `1`.
3. Cashier can modify quantities using `+` or `-` keys or pressing `F2` to edit quantity of the selected item.
4. Pressing `F8` opens the payment dialog:
   - Selects payment mode (Cash, Card, UPI, Credit).
   - Enter amount received (calculates change due).
   - Link customer by typing phone number (if customer doesn't exist, a quick-add popup appears).
5. Pressing `Enter` finishes the sale, saves invoice, commands the receipt printer to cut, and resets the billing screen.

### 6.2 Keyboard Shortcuts Map (Must-Have for Mouse-Free Operation)
- `F1`: Focus on Item Search field
- `F2`: Change Quantity of selected item
- `F3`: Change Discount (Percentage/Value)
- `F4`: Hold Cart / Draft Bill
- `F5`: Retrieve Draft Bill
- `F8`: Proceed to Payment & Checkout
- `ESC`: Cancel current transaction / Close modals

### 6.3 Offline Data Synchronization
- The application stores all data locally in an embedded SQLite database.
- A background worker polls for network connectivity.
- When online, it uses a synchronization protocol (Conflict-Free Replicated Data Types or basic Last-Write-Wins timestamps) to upload new transactions and pull updated product files from the central cloud database.

---

## 7. Non-Functional Requirements (NFRs)

### 7.1 Performance & Usability
- **Billing Latency:** Adding an item to the invoice cart must execute in under **50ms**. Checkout calculation and database save must complete in under **150ms**.
- **Cold Boot Time:** Desktop application must launch and display the dashboard in under **3 seconds**.
- **Keyboard Usability:** 100% of the billing and checkout workflow must be possible without touching a mouse.

### 7.2 Reliability & Availability
- **100% Offline Autonomy:** The core billing app must not require any active internet connection to start up, log in cashiers, add items, or print receipts.
- **Data Integrity:** Database updates must be transactional (ACID compliant). A local SQLite database backup must be zipped and saved to a secondary folder (or external USB drive, if configured) daily at day-close.

### 7.3 Compatibility & Interfaces
- **OS Support:** Windows 10 & 11 (primary target since 95%+ of retail shops run Windows machines).
- **Hardware Integration:**
  - Standard USB/Bluetooth Barcode Scanners (emulates keyboard input).
  - Thermal ESC/POS Receipt Printers (80mm/58mm).
  - Standard Laser/Inkjet Printers (A4/A5 invoices).
  - Cash Drawers (triggered by printer kick RJ11 connector).

---

## 8. Suggested Technology Stack

We propose a modern **Offline-First Desktop App** architecture. This avoids the latency and downtime risks of pure cloud POS systems while maintaining cloud synchronization benefits for owners.

```
+--------------------------------------------------------------+
|                        BillMaster Client                     |
|                                                              |
|   +--------------------+            +--------------------+   |
|   |    React Frontend  |            |   Electron / Tauri |   |
|   |  Vite + TS + CSS   | <========> |    Desktop Shell   |   |
|   +--------------------+            +--------------------+   |
|             ^                                 |              |
|             | (Reads/Writes)                  | (IPC)        |
|             v                                 v              |
|   +--------------------+            +--------------------+   |
|   |    Local SQLite    |            | System APIs        |   |
|   | (Embedded Database)|            | (Printer / USB)    |   |
|   +--------------------+            +--------------------+   |
+--------------------------------------------------------------+
                               |
                               | (Background Sync)
                               v
               +--------------------------------+
               |     Cloud Sync Engine API      |
               | Node.js / PostgreSQL / Prisma  |
               +--------------------------------+
```

### 8.1 Client-Side (Desktop App)
- **Shell Framework:** **Tauri** (Preferred over Electron for smaller bundle size ~10MB vs ~100MB, lower RAM utilization ~30MB vs ~150MB, and high security).
- **UI Library:** **React.js** with **TypeScript** and **Vite** for fast compilation.
- **Styling:** **Vanilla CSS** with CSS Variables (allows themes: Dark Mode, High Contrast for low-light shop counters).
- **Embedded Database:** **SQLite** (using Tauri-plugin-sql) for robust, local SQL storage.

### 8.2 Server-Side (Cloud Back-Up & Multi-Store Dashboard)
- **Backend API:** **Node.js** with **Express** or **Fastify** (TypeScript).
- **Database:** **PostgreSQL** hosted on cloud (e.g., Supabase, RDS) for multi-tenant backup.
- **ORM:** **Prisma** for database access.
- **Sync Protocol:** Secure WebSocket or polling-based REST endpoints with transaction logging and sync-tokens.

---

## 9. Future Enhancements

1. **Integrated Dynamic QR Display:** Connect a customer-facing display showing a dynamic UPI QR code for the exact invoice amount, updating in real-time.
2. **WhatsApp & SMS Invoice Dispatch:** Send automated, rich PDF bills to customer WhatsApp numbers, reducing thermal paper costs.
3. **Multi-Store Management:** A web dashboard for owners to manage pricing, view stock levels, and monitor sales across multiple physical locations from anywhere.
4. **AI-Powered Demand Forecasting:** Analyze sales history to predict low-stock dates and suggest purchase quantities for seasonal products.
5. **E-Invoicing Compliance:** Direct API integration with government tax systems for real-time invoice registration.

---

## 10. Success Metrics

To measure the product's value and efficiency, the following KPIs will be monitored:

| Metric Category | Key Performance Indicator (KPI) | Target Value |
| :--- | :--- | :--- |
| **System Reliability** | Local application crash-free sessions | > 99.9% |
| **User Efficiency** | Average time to process an invoice (5 items) | < 8 seconds |
| **Data Integrity** | Transaction sync success rate (offline to online) | 100.0% |
| **Store Management** | Reduced inventory discrepancy (real vs. recorded) | < 1% error margin |
| **Customer Retention**| Daily active users (DAUs) in shop environments | > 85% weekly retention |

---
