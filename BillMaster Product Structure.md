# BillMaster Product Structure & Specifications

This document defines the schema, standard units, and tax options for products managed under the BillMaster system.

---

## 1. Product Attributes

Every product in BillMaster consists of the following attributes:

| # | Attribute Name | Data Type | Description |
| :--- | :--- | :--- | :--- |
| 1 | **Product Name** | `String` | The display name of the item. |
| 2 | **SKU (Stock Keeping Unit)** | `String` | Unique internal product code for stock identification. |
| 3 | **Barcode** | `String` | EAN/UPC/Custom barcode value for quick scanner scanning (Unique, Nullable). |
| 4 | **Category** | `Reference` | Reference to the product's classification category. |
| 5 | **Unit** | `Enum / String` | Unit of measurement (e.g., Pcs, Kg, Litre). |
| 6 | **Purchase Price** | `Decimal` | Cost price paid to the supplier (excluding/including tax). |
| 7 | **Selling Price** | `Decimal` | The selling price (MRP/Retail price) of the item. |
| 8 | **GST %** | `Decimal` | Applicable Goods and Services Tax percentage. |
| 9 | **Current Stock** | `Decimal` | The current quantity of the product available in store. |
| 10 | **Minimum Stock Alert** | `Decimal` | Minimum inventory limit that triggers restocking notifications. |
| 11 | **Brand** | `String` | Manufacturer or brand name (Nullable). |
| 12 | **Description** | `Text` | Additional details, dimensions, specs, or paint mixing codes. |
| 13 | **Status** | `Enum` | Status flag (`Active` / `Inactive`). Inactive items are excluded from Billing search. |

---

## 2. Supported Units of Measurement (UoM)

To accommodate hardware stores, electrical outlets, paint stores, and grocery shops, the system supports the following standard units:

* **Piece (Pcs):** Individual count items (e.g., bulbs, switches, notebooks).
* **Kg (Kilogram):** Weight-based items (e.g., loose cement, nails, chemicals).
* **Gram (g):** Smaller weight measurements.
* **Litre (L):** Volumetric liquids (e.g., paint tins, thinners, oils).
* **Meter (m):** Length measurements (e.g., electrical wire, plumbing pipes, ropes).
* **Box:** Multi-item packages containing individual pieces.
* **Pack:** Bundled items.
* **Dozen:** 12-count bundles (e.g., specific stationery or hardware items).
* **Bag:** Large sacks (e.g., sand, wall putty, fertilizers).

---

## 3. GST (Goods & Services Tax) Options

Tax configurations are flexible and support standard tax brackets as well as custom overrides:

* **0%** (Exempt/Tax-free items like fresh produce, books)
* **5%** (Basic commodities)
* **12%** (Standard rate, e.g., processed food, electrical parts)
* **18%** (Standard service/goods rate, e.g., paints, metal hardware, steel)
* **28%** (Luxury/Demerit goods, e.g., cement, premium electronics)
* **Flexible Override:** Admin users can customize specific tax percentages if regional rates change or special exemptions apply.
