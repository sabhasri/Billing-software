# BillMaster User Flow Specification

This document details the user navigation paths, module relationships, and functional workflows for the BillMaster Retail Billing & Inventory Management System.

---

## 1. System Navigation & Dashboard

```mermaid
graph TD
    Login[Admin Login] --> Dashboard[Dashboard Overview]
    Dashboard --> Products[Products]
    Dashboard --> Categories[Categories]
    Dashboard --> Inventory[Inventory]
    Dashboard --> POS[Billing POS]
    Dashboard --> Customers[Customers]
    Dashboard --> Reports[Reports]
    Dashboard --> Settings[Settings]
```

---

## 2. Product Flow

```mermaid
graph TD
    Categories[Categories] --> AddCategory[Add Category]
    AddCategory --> AddProduct[Add Product]
    AddProduct --> ManageStock[Manage Stock]
```

---

## 3. Billing Flow (POS)

```mermaid
graph TD
    OpenPOS[Open POS] --> SearchProduct[Search Product]
    SearchProduct --> AddCart[Add Product to Cart]
    AddCart --> EnterQty[Enter Quantity]
    EnterQty --> ApplyDiscount[Apply Discount - Optional]
    ApplyDiscount --> CalculateGST[Calculate GST]
    CalculateGST --> GenInvoice[Generate Invoice]
    GenInvoice --> PrintDownload[Print / Download Invoice]
```

---

## 4. Inventory Flow

### 4.1 Purchase Inflow
```mermaid
graph LR
    PurchaseStock[Purchase Stock] --> StockIn[Stock In]
    StockIn --> InventoryUpdatedPlus[Inventory Updated]
```

### 4.2 Sales Outflow
```mermaid
graph LR
    Sale[Sale] --> StockOut[Stock Out]
    StockOut --> InventoryUpdatedMinus[Inventory Updated]
```

---

## 5. Report Flow

```
                      +-----------------------------+
                      |         Report Flow         |
                      +-----------------------------+
                                     |
       +--------------+--------------+-------------+--------------+
       |              |              |             |              |
       v              v              v             v              v
  +----------+   +----------+   +----------+  +----------+   +----------+
  |  Daily   |   | Monthly  |   |   Top    |  |   Low    |   | Customer |
  |  Sales   |   |  Sales   |   | Selling  |  |  Stock   |   | Reports  |
  +----------+   +----------+   +----------+  +----------+   +----------+
```
