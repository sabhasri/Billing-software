# BillMaster Data Model Specification

This document outlines the database schema, entity structures, and relationships for the BillMaster Retail Billing & Inventory Management System.

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    USERS ||--o{ SALES : "processes"
    USERS ||--o{ INVENTORY_TRANSACTIONS : "performs"
    CATEGORIES ||--o{ PRODUCTS : "classifies"
    PRODUCTS ||--o{ SALE_ITEMS : "ordered_in"
    PRODUCTS ||--o{ INVENTORY_TRANSACTIONS : "tracked_by"
    CUSTOMERS ||--o{ SALES : "places"
    SUPPLIERS ||--o{ INVENTORY_TRANSACTIONS : "supplies"
    SALES ||--|{ SALE_ITEMS : "contains"
```

---

## 2. Entity Details & Schema Definition

### 2.1 Users
Stores credentials and permissions for store personnel.
* **Fields:**
  - `id` (UUID/Integer, Primary Key)
  - `username` (String, Unique)
  - `password_hash` (String)
  - `role` (Enum: `Admin`, `Cashier`)
  - `created_at` (DateTime)

### 2.2 Categories
Product classification for easier inventory searching and tax application.
* **Fields:**
  - `id` (Integer, Primary Key)
  - `name` (String, Unique) (e.g., `Hardware`, `Electrical`, `Paint`, `Grocery`)
  - `default_gst_rate` (Decimal) (Default tax percentage)
  - `created_at` (DateTime)

### 2.3 Products
Catalog of items available for sale.
* **Fields:**
  - `id` (Integer, Primary Key)
  - `barcode` (String, Unique, Nullable) (For scanner lookup)
  - `sku` (String, Unique, Nullable)
  - `name` (String)
  - `description` (String, Nullable)
  - `category_id` (Integer, Foreign Key -> `Categories.id`)
  - `cost_price` (Decimal)
  - `selling_price` (Decimal)
  - `gst_rate` (Decimal) (Specific tax slab for this item)
  - `stock_quantity` (Decimal) (Supports fractional units like meters or kilograms)
  - `min_stock_threshold` (Decimal) (Alert level for low stock)
  - `created_at` (DateTime)

### 2.4 Customers
Profiles for tracking retail history and credit (Khata ledger).
* **Fields:**
  - `id` (Integer, Primary Key)
  - `name` (String)
  - `phone` (String, Unique) (Used as customer search key)
  - `email` (String, Nullable)
  - `outstanding_credit` (Decimal, Default: `0.00`) (Khata balance)
  - `created_at` (DateTime)

### 2.5 Suppliers
Vendors who restock shop inventory.
* **Fields:**
  - `id` (Integer, Primary Key)
  - `name` (String)
  - `company_name` (String, Nullable)
  - `phone` (String)
  - `email` (String, Nullable)
  - `gst_number` (String, Nullable)
  - `outstanding_balance` (Decimal, Default: `0.00`)
  - `created_at` (DateTime)

### 2.6 Inventory (Transactions)
Tracks physical stock ins, stock outs, and manual overrides/adjustments.
* **Fields:**
  - `id` (Integer, Primary Key)
  - `product_id` (Integer, Foreign Key -> `Products.id`)
  - `transaction_type` (Enum: `Stock In`, `Stock Out`, `Stock Adjustment`)
  - `quantity` (Decimal) (Negative for stock out/adjustment drop)
  - `supplier_id` (Integer, Foreign Key -> `Suppliers.id`, Nullable)
  - `remarks` (String, Nullable) (Reason for manual adjustments)
  - `user_id` (Integer, Foreign Key -> `Users.id`) (Employee processing transaction)
  - `created_at` (DateTime)

### 2.7 Sales (Invoices)
Core transaction record for every checkout.
* **Fields:**
  - `id` (Integer, Primary Key)
  - `invoice_number` (String, Unique) (e.g., `INV-2026-0001`)
  - `date` (DateTime)
  - `customer_id` (Integer, Foreign Key -> `Customers.id`, Nullable)
  - `cashier_id` (Integer, Foreign Key -> `Users.id`)
  - `subtotal` (Decimal)
  - `discount_amount` (Decimal, Default: `0.00`)
  - `tax_amount` (Decimal) (Total GST calculated)
  - `total_amount` (Decimal)
  - `payment_mode` (Enum: `Cash`, `Card`, `UPI`, `Credit`)
  - `created_at` (DateTime)

### 2.8 Sale Items
Line items for each checkout transaction.
* **Fields:**
  - `id` (Integer, Primary Key)
  - `sale_id` (Integer, Foreign Key -> `Sales.id`)
  - `product_id` (Integer, Foreign Key -> `Products.id`)
  - `quantity` (Decimal)
  - `unit_price` (Decimal) (Locked sale price at transaction time)
  - `gst_rate` (Decimal) (Locked tax percentage at transaction time)
  - `total_price` (Decimal)

### 2.9 Settings
Local configurations for invoice generation and hardware setup.
* **Fields:**
  - `id` (Integer, Primary Key, Auto-enforces single row)
  - `store_name` (String)
  - `store_address` (String)
  - `store_phone` (String)
  - `gst_number` (String, Nullable)
  - `invoice_prefix` (String, Default: `INV`)
  - `thermal_printer_name` (String, Nullable)
  - `invoice_footer_note` (String, Nullable)
  - `updated_at` (DateTime)

### 2.10 Reports (Views / Aggregations)
Virtual or materialised logic mapping operational metrics.
* **Sales Reports:** Aggregated `Sales` by date ranges, payment modes, or cashiers.
* **Inventory Reports:** Stock lists showing items where `stock_quantity <= min_stock_threshold` and valuation reports (Average Cost * Quantity).
