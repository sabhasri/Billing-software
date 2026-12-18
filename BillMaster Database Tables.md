# BillMaster Database Tables Schema Specification

This document details the database tables, data types, constraints, and relations designed for the BillMaster Retail Billing & Inventory Management System.

---

## 1. Schema Definitions & Table Details

### 1.1 USERS
Stores employee credentials and authorization roles.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `name` (VARCHAR(100), Not Null)
  - `email` (VARCHAR(150), Unique, Not Null)
  - `password` (VARCHAR(255), Not Null) (Bcrypt hash)
  - `role` (VARCHAR(20), Not Null) (Check: `Admin` or `Cashier`)

### 1.2 STORES
Contains information about the retail store branch.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `store_name` (VARCHAR(150), Not Null)
  - `address` (TEXT, Not Null)
  - `gst_number` (VARCHAR(15), Nullable)
  - `phone` (VARCHAR(15), Not Null)

### 1.3 WAREHOUSES
Tracks storage facilities associated with stores.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `store_id` (INTEGER, Foreign Key -> `STORES.id` ON DELETE CASCADE)
  - `warehouse_name` (VARCHAR(100), Not Null)
  - `location` (VARCHAR(255), Nullable)

### 1.4 CATEGORIES
Classifies products for tax mapping and report organization.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `category_name` (VARCHAR(100), Unique, Not Null)

### 1.5 PRODUCTS
Main catalog of inventory items.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `product_name` (VARCHAR(200), Not Null)
  - `sku` (VARCHAR(50), Unique, Nullable)
  - `barcode` (VARCHAR(50), Unique, Nullable)
  - `category_id` (INTEGER, Foreign Key -> `CATEGORIES.id` ON DELETE SET NULL)
  - `purchase_price` (DECIMAL(10,2), Not Null)
  - `selling_price` (DECIMAL(10,2), Not Null)
  - `gst_percentage` (DECIMAL(5,2), Default 0.00)
  - `unit` (VARCHAR(20), Default 'Piece')
  - `min_stock` (DECIMAL(10,2), Default 0.00) (Low stock alert threshold)
  - `status` (VARCHAR(10), Default 'Active') (Check: `Active` or `Inactive`)

### 1.6 PRODUCT_BATCHES
Manages stock batches, expiry logs (crucial for groceries and paints).
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `product_id` (INTEGER, Foreign Key -> `PRODUCTS.id` ON DELETE CASCADE)
  - `batch_no` (VARCHAR(50), Not Null)
  - `expiry_date` (DATE, Nullable)
  - `quantity` (DECIMAL(10,2), Default 0.00)

### 1.7 CUSTOMERS
Profiles for recording customer transactions and outstanding credit.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `customer_name` (VARCHAR(150), Not Null)
  - `mobile` (VARCHAR(15), Unique, Not Null)
  - `address` (TEXT, Nullable)

### 1.8 SUPPLIERS
Vendor profiles supplying raw stock.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `supplier_name` (VARCHAR(150), Not Null)
  - `mobile` (VARCHAR(15), Not Null)
  - `gst_number` (VARCHAR(15), Nullable)

### 1.9 SALES
Tracks main checkout transactions (Invoices).
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `invoice_no` (VARCHAR(50), Unique, Not Null)
  - `customer_id` (INTEGER, Foreign Key -> `CUSTOMERS.id` ON DELETE SET NULL, Nullable)
  - `user_id` (INTEGER, Foreign Key -> `USERS.id` ON DELETE RESTRICT) (Cashier ID)
  - `total_amount` (DECIMAL(12,2), Not Null)
  - `tax_amount` (DECIMAL(10,2), Not Null)
  - `created_at` (TIMESTAMP, Default CURRENT_TIMESTAMP)

### 1.10 SALE_ITEMS
Stores specific product transactions per sale.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `sale_id` (INTEGER, Foreign Key -> `SALES.id` ON DELETE CASCADE)
  - `product_id` (INTEGER, Foreign Key -> `PRODUCTS.id` ON DELETE RESTRICT)
  - `quantity` (DECIMAL(10,2), Not Null)
  - `price` (DECIMAL(10,2), Not Null) (Lock unit price at sale)
  - `tax` (DECIMAL(10,2), Not Null) (Lock tax calculated for this item)

### 1.11 INVENTORY_TRANSACTIONS
General ledger mapping changes in physical stock.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Auto-Increment)
  - `product_id` (INTEGER, Foreign Key -> `PRODUCTS.id` ON DELETE CASCADE)
  - `warehouse_id` (INTEGER, Foreign Key -> `WAREHOUSES.id` ON DELETE CASCADE)
  - `transaction_type` (VARCHAR(20), Not Null) (e.g., `Stock In`, `Stock Out`, `Adjustment`)
  - `quantity` (DECIMAL(10,2), Not Null) (Positive or negative)
  - `date` (TIMESTAMP, Default CURRENT_TIMESTAMP)

### 1.12 SETTINGS
Saves configurations for customized invoice prints.
* **SQL Data Types & Constraints:**
  - `id` (INTEGER, Primary Key, Limit to 1 row)
  - `store_logo` (VARCHAR(255), Nullable) (File path/base64 URL)
  - `invoice_prefix` (VARCHAR(10), Default 'INV')
  - `gst_enabled` (BOOLEAN, Default True)

---

## 2. SQL DDL Script (Reference Implementation)

Below is an SQL standard script matching the requirements:

```sql
-- 1. STORES
CREATE TABLE STORES (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_name VARCHAR(150) NOT NULL,
    address TEXT NOT NULL,
    gst_number VARCHAR(15),
    phone VARCHAR(15) NOT NULL
);

-- 2. USERS
CREATE TABLE USERS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('Admin', 'Cashier'))
);

-- 3. WAREHOUSES
CREATE TABLE WAREHOUSES (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER,
    warehouse_name VARCHAR(100) NOT NULL,
    location VARCHAR(255),
    FOREIGN KEY (store_id) REFERENCES STORES(id) ON DELETE CASCADE
);

-- 4. CATEGORIES
CREATE TABLE CATEGORIES (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category_name VARCHAR(100) UNIQUE NOT NULL
);

-- 5. PRODUCTS
CREATE TABLE PRODUCTS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_name VARCHAR(200) NOT NULL,
    sku VARCHAR(50) UNIQUE,
    barcode VARCHAR(50) UNIQUE,
    category_id INTEGER,
    purchase_price DECIMAL(10,2) NOT NULL,
    selling_price DECIMAL(10,2) NOT NULL,
    gst_percentage DECIMAL(5,2) DEFAULT 0.00,
    unit VARCHAR(20) DEFAULT 'Piece',
    min_stock DECIMAL(10,2) DEFAULT 0.00,
    status VARCHAR(10) DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
    FOREIGN KEY (category_id) REFERENCES CATEGORIES(id) ON DELETE SET NULL
);

-- 6. PRODUCT_BATCHES
CREATE TABLE PRODUCT_BATCHES (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER,
    batch_no VARCHAR(50) NOT NULL,
    expiry_date DATE,
    quantity DECIMAL(10,2) DEFAULT 0.00,
    FOREIGN KEY (product_id) REFERENCES PRODUCTS(id) ON DELETE CASCADE
);

-- 7. CUSTOMERS
CREATE TABLE CUSTOMERS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name VARCHAR(150) NOT NULL,
    mobile VARCHAR(15) UNIQUE NOT NULL,
    address TEXT
);

-- 8. SUPPLIERS
CREATE TABLE SUPPLIERS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_name VARCHAR(150) NOT NULL,
    mobile VARCHAR(15) NOT NULL,
    gst_number VARCHAR(15)
);

-- 9. SALES
CREATE TABLE SALES (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_no VARCHAR(50) UNIQUE NOT NULL,
    customer_id INTEGER,
    user_id INTEGER,
    total_amount DECIMAL(12,2) NOT NULL,
    tax_amount DECIMAL(10,2) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (customer_id) REFERENCES CUSTOMERS(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES USERS(id) ON DELETE RESTRICT
);

-- 10. SALE_ITEMS
CREATE TABLE SALE_ITEMS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id INTEGER,
    product_id INTEGER,
    quantity DECIMAL(10,2) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    tax DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (sale_id) REFERENCES SALES(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES PRODUCTS(id) ON DELETE RESTRICT
);

-- 11. INVENTORY_TRANSACTIONS
CREATE TABLE INVENTORY_TRANSACTIONS (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER,
    warehouse_id INTEGER,
    transaction_type VARCHAR(20) NOT NULL,
    quantity DECIMAL(10,2) NOT NULL,
    date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (product_id) REFERENCES PRODUCTS(id) ON DELETE CASCADE,
    FOREIGN KEY (warehouse_id) REFERENCES WAREHOUSES(id) ON DELETE CASCADE
);

-- 12. SETTINGS
CREATE TABLE SETTINGS (
    id INTEGER PRIMARY KEY AUTOINCREMENT CHECK (id = 1), -- Enforces single row
    store_logo VARCHAR(255),
    invoice_prefix VARCHAR(10) DEFAULT 'INV',
    gst_enabled BOOLEAN DEFAULT 1
);
```
