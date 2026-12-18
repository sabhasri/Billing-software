# BillMaster Dashboard Layout Blueprint

This document details the UI design and layout grid for the BillMaster Dashboard, optimizing navigation speed, data density, and visibility of key retail operations.

---

## 1. Visual Wireframe Structure

```
+------------------------------------------------------------------------------------+
| LEFT SIDEBAR          | TOP HEADER                                                 |
|                       | Store Name | [ Search... ]   (Bell) Notifications | User  |
| - Dashboard           +------------------------------------------------------------+
| - Billing (POS)       | MAIN CONTENT                                               |
| - Products            |                                                            |
| - Categories          | +---------------+ +---------------+ +----------+ +--------+ |
| - Inventory           | | Today's Sales | | Total Products| | Low Stock| | Total  | |
| - Customers           | | $1,245.50     | | 1,420 Items   | | 12 Alerts| | Cust.  | |
| - Suppliers           | +---------------+ +---------------+ +----------+ +--------+ |
| - Reports             |                                                            |
| - Settings            | +---------------------------------+ +--------------------+ |
|                       | | Sales Chart                     | | Inventory Overview | |
|                       | | [=============================] | | [============]     | |
|                       | +---------------------------------+ +--------------------+ |
|                       |                                                            |
|                       | +--------------------+ +---------------------------------+ |
|                       | | Recent Sales       | | Low Stock Alerts                | |
|                       | | - INV-001 $120.00  | | - Wire 2.5mm (2 meters left)    | |
|                       | +--------------------+ +---------------------------------+ |
+------------------------------------------------------------------------------------+
```

---

## 2. Component Specifications

### 2.1 Left Sidebar
Persistent navigation drawer on desktop, collapsible on tablet/mobile views.
* **Dashboard:** Redirects to the central statistics panel.
* **Billing (POS):** Launches the keyboard-optimized sales screen.
* **Products:** Inventory catalog manager (create, search, edit items).
* **Categories:** Add/configure grouping folders and tax percentages.
* **Inventory:** Track stock levels, manually adjust levels, and handle inward stock.
* **Customers:** View profiles and manage customer credit (Khata ledger).
* **Suppliers:** Catalog supplier contacts, purchase history, and balances.
* **Reports:** Review daily/monthly logs, GST reports, and margins.
* **Settings:** Update store information, customize receipt layouts, and configure system details.

### 2.2 Top Header
Provides universal utility access across all modules.
* **Store Name:** Branding display corresponding to the branch settings.
* **Search Bar:** Global search input for quick lookup of products, invoices, or customer details.
* **Notifications:** Pop-up tray detailing low-stock alerts, pending supplier deliveries, or overdue credits.
* **User Profile:** Shows cashier avatar, name, role (Admin/Cashier), and a quick logout option.

### 2.3 Main Content Area (Layout Grid)

#### Row 1: KPI Summary Cards
* **Today's Sales:** Displaying gross revenue for the calendar day.
* **Total Products:** Total count of registered inventory listings.
* **Low Stock Items:** Red alert tag showing count of products below safety limit.
* **Total Customers:** Cumulative registered customer profile count.

#### Row 2: Charts & Analytical Widgets
* **Sales Chart:** A modern area or bar chart visualizing revenue trends (Last 7 Days vs. Previous 7 Days).
* **Inventory Overview:** A donut chart showing stock distribution across Categories.

#### Row 3: Actionable Data Tables
* **Recent Sales:** Live table showing latest checkout transactions (Invoice #, Time, Customer, Total, Payment Status).
* **Low Stock Alerts:** Highlights items that need restocking, with a one-click "Create Purchase Order" link.

---

## 3. Design Style Guidelines

* **Theme:** Modern SaaS interface utilizing a clean white background combined with professional Slate/Charcoal navigation elements.
* **Aesthetic Feel:** Minimizes heavy gradients and drop shadows in favor of subtle border rules, clean grid alignments, and high readability.
* **Palette:**
  - Background: White (`#FFFFFF`) and Light Gray (`#F9FAFB`).
  - Typography: Neutral Charcoal (`#1F2937`) for readability.
  - Accent Color: Emerald Green (`#10B981`) for successful checkouts/sales; Crimson (`#EF4444`) for low-stock alerts.
* **Responsive Layout:** Responsive Flexbox/CSS Grid scaling down to tablet or mobile widths (collapses sidebar into a hamburger menu).
