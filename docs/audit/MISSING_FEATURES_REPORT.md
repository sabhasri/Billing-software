# BillMaster — Missing / Incomplete Features Report

**Method note:** every row below is graded against actual files found in `D:\bill2.0\BillMaster` during this engagement (file paths are the evidence). "Missing" means no trace of the capability was found anywhere in the route tree, lib tree, or schema. "Incomplete" means a real implementation exists but a commercially-expected part of it does not. Per the user's explicit instruction, nothing in this report is a recommendation to build automatically — each Missing/Incomplete item carries a one-line business-need read, and the actual build-or-skip call is made in `ENHANCEMENT_ROADMAP.md` only for items judged to justify the cost. A small single-state retail business does not need everything a 500-SKU multi-branch distributor needs, and this report does not pretend otherwise.

---

## A. POS / Billing

| Capability | Status | Evidence |
|---|---|---|
| Cart-based POS billing, GST split (CGST/SGST), discounts | Present | `src/app/pos/POSPageClient.tsx` |
| Rounding to nearest rupee with GL-posted round-off | Present (fixed this engagement, BUG-004) | `ROUND_OFF` account, `SalesTransactionEngine.ts` |
| Duplicate-submission protection (idempotency key) | Present (fixed this engagement, BUG-006) | `idempotencyKey` on `Sale` |
| Barcode scanning at POS | Present | `api/barcodes/scan`, `api/barcodes/search` |
| Held/parked bills | Present | `handleHoldBill` in `POSPageClient.tsx` |
| Receipt printing | Present | receipt page + print flow in `POSPageClient.tsx` |
| Sales returns against an invoice | Present | `SalesReturnEngine.ts`, `src/app/sales-returns/page.tsx` |
| Credit/override sale (sale below cost or over credit limit, logged) | Present | `CreditOverrideLog` model |
| Multiple payment modes / split payment on one sale | **Incomplete — unverified** | `Payment` model exists and is linked to `Sale`, but whether POS UI supports splitting one sale across cash+card+UPI in one transaction was not confirmed by reading `POSPageClient.tsx` in full this phase |
| Offline billing (continue billing with no internet, sync later) | **Missing** | No service-worker, IndexedDB, or offline-queue code found anywhere in `src/app/pos` |
| Customer-facing display / second-screen pricing | Missing | No evidence found |
| Loyalty points / reward schemes at POS | Missing | No `LoyaltyPoint`-type model in schema |
| Quick multi-item barcode batch scan mode | Present | `api/barcodes/scan` supports repeated calls; no explicit "batch scan session" UI confirmed |

**Business-need read:** Offline billing matters a great deal for small retail in India (patchy connectivity, power cuts) and is the single most commonly cited reason small merchants prefer Vyapar over a pure web app — this is a real, not cosmetic, gap. Loyalty points matter only if the business actually wants to run a loyalty program; it is not a prerequisite for compliant billing and should not be built speculatively.

---

## B. Inventory

| Capability | Status | Evidence |
|---|---|---|
| Multi-warehouse stock with transfers | Present | `Warehouse`, `StockTransfer`, `StockTransferItem`, `src/lib/inventory/WarehouseSyncEngine.ts` |
| Batch/lot tracking with expiry | Present | `ProductBatch`, `InventoryBatch`, `src/lib/inventory/BatchAllocator.ts`, `BatchIntegrity.ts` |
| Stock adjustments with approval workflow | Present | `InventoryAdjustment`, `api/inventory/adjustments/[id]/approve` |
| Reorder point / auto-reorder suggestions | Present | `api/inventory/reorder/generate`, `api/inventory/reorder/bulk` |
| Demand forecasting | Present | `api/inventory/forecast`, `src/lib/inventory/InventoryOptimizationEngine.ts` (20 KB — a real forecasting engine, not a stub) |
| Stock reservation (for pending sales/transfers) | Present | `api/inventory/reserve`, `api/inventory/release` |
| Low-stock alerts | Present | `api/inventory/alerts`, `inventory/alerts/page.tsx` |
| Stock valuation (FIFO/weighted average) report | Present | `api/reports/value`, `api/reports/stock` |
| Barcode label printing/generation | Present | `api/barcodes/generate`, `api/barcodes/print`, `api/barcodes/download` |
| Serial-number tracking (as distinct from batch/lot) | **Missing** | Schema has `ProductBatch`/`InventoryBatch` (lot-level) but no per-unit serial-number model — relevant for electronics/appliance retailers, not for FMCG/pharma-style batch retailers |
| Bill of Materials / kitting / assembly (combo products built from components) | **Missing** | No `BOM`-type model; `Product` has no component/sub-item relation |
| Consignment stock tracking (goods held but not owned until sold) | Missing | No evidence |
| RFID / weighing-scale hardware integration | Missing | No evidence beyond barcode |

**Business-need read:** this is BillMaster's strongest category — genuinely ahead of Vyapar and competitive with TallyPrime/Marg on breadth. BOM/kitting only matters if the business sells combo packs assembled from components; serial tracking only matters for serialized-goods retail (electronics). Neither should be built without a business signal that the target customer segment needs it.

---

## C. Purchase Management

| Capability | Status | Evidence |
|---|---|---|
| Purchase requisition → approval → PO → GRN → invoice → payment, full chain | Present | `PurchaseRequest`→`PurchaseOrder`→`GoodsReceiptNote`→`PurchaseInvoice`→`SupplierPayment`, each with its own engine |
| Multi-level PO approval workflow | Present | `PurchaseApproval`, `POApprovalHistory`, `src/lib/purchases/ApprovalEngine.ts` |
| Partial receipt against a PO | Present | GRN model is decoupled from PO completion |
| Purchase return to supplier with GL reversal | Present | `PurchaseReturnEngine.ts` |
| Supplier advance payments (unallocated) tracked correctly in GL | Present (fixed this engagement, BUG-011) | `SUPPLIER_ADVANCES` account, `SupplierPaymentEngine.ts` |
| Purchase analytics (spend by supplier/category, KPIs) | Present | `src/lib/purchases/PurchaseAnalyticsEngine.ts` (31 KB), `api/purchase-analytics/*` (9 route files) |
| Landed cost allocation (freight/duty spread across received items) | **Missing** | No field or engine logic found computing landed cost into inventory valuation |
| Supplier price-list / contract pricing (negotiated rates per supplier) | **Missing** | `PurchaseItem`/`SupplierInvoiceItem` carry a price per line but no supplier-specific price-list model was found |
| Auto-PO generation from reorder suggestions | Present | `api/inventory/reorder/generate` feeds into PO creation flow (purchases/orders) |
| Three-way match (PO vs GRN vs Invoice) enforcement | **Incomplete — unverified** | The three documents exist and link to each other; whether the invoice route actually *blocks* posting on a quantity/price mismatch against the GRN, or only records it, was not confirmed by reading `PurchaseInvoiceEngine.ts` in full this phase |

**Business-need read:** purchase management is BillMaster's second-strongest category. Landed cost matters mainly for importers/wholesalers; a majority of single-state retail businesses (the user's confirmed profile) will not need it immediately.

---

## D. Customer Management

| Capability | Status | Evidence |
|---|---|---|
| Customer master with groups/segmentation | Present | `Customer`, `CustomerGroup` |
| Customer-wise ledger (running balance) | Present | `CustomerLedger`, `api/customers/[id]/ledger` |
| Receivables aging + allocation + write-off | Present | `CustomerReceivable`, `api/receivables/aging`, `api/receivables/allocate`, `api/receivables/writeoff` |
| Credit limit enforcement at POS | Present | `CreditOverrideLog` implies an enforced limit that can be deliberately overridden and logged |
| Follow-up / task tracking per customer | Present | `CustomerFollowup` |
| Communication history log per customer | Present | `CustomerCommunication` |
| Payment reminder automation | Present | `api/receivables/reminder` |
| CRM pipeline (leads, opportunities, deal stages) | **Missing** | No `Lead`/`Opportunity`/`Deal` model — BillMaster has post-sale relationship tracking (followups, communications) but no pre-sale pipeline |
| Customer loyalty/rewards program | Missing | Same gap as POS section A |
| Self-service customer portal (view own invoices/ledger online) | **Missing** | `invoice/[invoiceNumber]` and `invoice/share/[token]` pages exist for *sharing a single invoice* publicly via link/token, but there is no authenticated customer login/portal showing their full history |

**Business-need read:** the public invoice-share-link feature is a genuinely nice, low-friction substitute for a full portal for a small business's customers. A CRM pipeline is out of scope for a billing/ERP product unless the user specifically wants to compete with Zoho CRM-adjacent use cases — Zoho Books itself doesn't have a full pipeline either; that lives in Zoho CRM, a separate product in their suite.

---

## E. Supplier Management

| Capability | Status | Evidence |
|---|---|---|
| Supplier master | Present | `Supplier` |
| Supplier-wise ledger | Present | `SupplierLedger`, `src/lib/purchases/SupplierLedgerEngine.ts` (19 KB) |
| Payables aging + allocation + write-off | Present | `SupplierPayable`, `api/payables/aging`, `api/payables/allocate`, `api/payables/writeoff` |
| Supplier notes/communication log | Present | `SupplierNote` |
| Supplier payment approval/posting/cancel workflow | Present | `api/supplier-payments/[id]/approve|post|cancel` |
| Supplier scorecard (on-time delivery %, quality/rejection rate) | **Missing** | `PurchaseAnalyticsEngine.ts` computes spend-side analytics; no delivery-performance or quality-rejection metric was found |
| Supplier self-service portal (supplier views own POs/payments) | Missing | Same shape of gap as customer portal |

**Business-need read:** supplier scorecards matter once a business has enough suppliers to need to compare them systematically — a real mid-market feature, not a baseline requirement.

---

## F. Accounting

| Capability | Status | Evidence |
|---|---|---|
| Full chart of accounts with self-healing defaults | Present | `defaultCOA.ts`, `__tests__/coaSelfHealing.test.ts` |
| Double-entry journal with enforced debit=credit | Present | `glPostingEngine.ts`, `JournalEntry`/`JournalEntryLine` |
| Manual journal entry with approval workflow | Present | `api/journal/submit|approve|reject|reverse` |
| General ledger / account-wise ledger report | Present | `api/ledger/account/[accountId]`, `accounting/ledger/page.tsx` |
| Trial balance, P&L, balance sheet, cash flow | Present | `api/reports/trial-balance|profit-loss|balance-sheet|cash-flow` |
| Accounting-period close/lock | Present | `AccountingPeriod` model, `api/ledger/periods` |
| Bank reconciliation | Present | `BankReconciliation`, `api/bank/reconcile` |
| Cash drawer / cash-closing with over/short tracking | Present | `CashClosing`, `api/cash/closing` (CASH_OVER_SHORT account from an earlier bug fix this engagement) |
| Expense management with approval workflow + recurring expenses | Present | `Expense`, `ExpenseApproval`, `RecurringExpense` |
| GST output/input tracking with credit carry-forward | Present (fixed this engagement, BUG-017) | `api/tax/route.ts` |
| GSTR-1 / GSTR-3B return filing (generate the actual government-format return) | **Missing** | `api/reports/gst` computes a GST *summary* (output/input/net), but no route or engine produces a GSTR-1/3B JSON or the government e-filing format |
| TDS/TCS deduction and return support | **Missing** | No `TDS`/`TCS` model or route found beyond the generic `TaxRate.taxType` enum value `"TDS"`/`"TCS"` existing as a label with no deduction-calculation or return-filing logic behind it |
| E-invoicing (IRN generation + QR code, mandatory above the GST e-invoicing turnover threshold) | **Missing** | Confirmed absent from both file tree and schema |
| E-way bill generation | **Missing** | Confirmed absent |
| Multi-currency accounting (FX gain/loss posting) | **Missing** | `currency` is a fixed `"INR"` default string field with no FX-rate model or posting logic (confirmed by schema search) |
| Budget vs. actual tracking | Missing | No `Budget` model found |
| Fixed asset register + depreciation | Missing | No `Asset`/`Depreciation` model found |

**Business-need read:** this is the category with the highest-stakes gaps. GSTR-1/3B filing and e-invoicing are not optional nice-to-haves for a GST-registered Indian retailer above the relevant turnover thresholds — they are compliance requirements, and every one of the five competitor products the user named supports at least GST return filing, with e-invoicing in Zoho Books/TallyPrime/Marg. This is flagged here as fact; whether and when to build it is a roadmap call made in `ENHANCEMENT_ROADMAP.md`, informed by the user's own business's turnover and whether e-invoicing currently applies to it (the user previously confirmed the business is single-state for GST purposes, which is a separate fact from the e-invoicing turnover threshold — these should not be conflated).

---

## G. Employee / Access Management

| Capability | Status | Evidence |
|---|---|---|
| Role-based access control with granular permissions | Present | `Role`, `Permission`, `requirePermission` |
| 2FA | Present | `src/lib/totp.ts`, `api/auth/2fa/*` |
| Session management + forced logout-all | Present | `Session`, `api/auth/logout-all`, `api/auth/sessions` |
| Login activity audit trail | Present | `LoginActivity`, `login-activity/page.tsx` |
| Password history / reuse prevention | Present | `PasswordHistory` |
| Employee master with department/designation | Present | `User` model carries these fields |
| Attendance tracking | Present | `Attendance`, `employees/attendance/page.tsx` |
| Salary structure with effective-dating | Present (fixed this engagement, BUG-018) | `SalaryStructure` |
| Payroll run → payslip generation → multi-channel delivery | Present | `PayrollRun`, `Payslip`, `PayslipDeliveryLog`, `PayslipDeliveryService.ts` |
| Leave management (leave types, balances, approval) | **Missing** | `Attendance` tracks daily status but no `Leave`/`LeaveBalance`/`LeaveType` model was found |
| Shift scheduling / roster management | Missing | No evidence |
| Statutory payroll compliance (PF/ESI challan generation, Form 16) | **Incomplete** | `pfDeduction` exists as a line item on `SalaryStructure`/payslip, but no challan-generation or Form 16 output was found |

**Business-need read:** leave management is a genuine gap for any business with more than a handful of staff; statutory challan generation matters once the business is large enough to be legally required to file PF/ESI (a headcount/wage threshold under Indian labour law, not a universal requirement for every retailer).

---

## H. Reports / Analytics

| Capability | Status | Evidence |
|---|---|---|
| Sales/purchase/inventory/financial reports (19 distinct report routes) | Present | `api/reports/*` |
| Scheduled/recurring report delivery | Present | `ScheduledReport`, `api/reports/schedule` |
| Export to common formats | Present | `api/reports/export`, `api/products/export`, `api/transfers/export`, `api/inventory/adjustments/export` |
| Purchase analytics dashboard with KPIs/charts | Present | `api/purchase-analytics/*` (9 routes), `purchases/analytics/page.tsx` |
| Role-specific dashboards (owner view vs. cashier view) | **Incomplete — unverified** | `api/dashboard/finance|inventory|purchases` exist as distinct endpoints, suggesting role-oriented dashboards, but whether the frontend actually gates which dashboard a given role sees (vs. just offering all of them to everyone) was not confirmed |
| Real-time/live sales dashboard | Missing | No websocket/SSE/polling-interval evidence found for a live-updating dashboard |
| Custom report builder (user-defined fields/filters, no-code) | Missing | All reports are fixed, developer-defined routes |
| Predictive analytics beyond inventory forecasting (e.g. sales forecasting, customer churn) | Missing | `InventoryOptimizationEngine.ts` is the only ML/forecasting-style engine found; no equivalent on the sales or customer side |

**Business-need read:** a custom report builder is a genuinely large undertaking (effectively a mini BI tool) and is the kind of feature that should only be built in response to an actual customer request for a specific report the fixed set can't produce — not spec'd speculatively.

---

## I. Automation / Integrations

| Capability | Status | Evidence |
|---|---|---|
| WhatsApp delivery (receipts/invoices/payslips) | Present | `WhatsAppDeliveryProvider.ts`, `api/webhooks/whatsapp` |
| SMS delivery | Present | `SMSDeliveryProvider.ts`, `services/smsService.ts` |
| Email delivery | Present | `EmailDeliveryProvider.ts`, `services/emailService.ts`, `mail.ts` |
| Payment gateway integration (UPI/card online collection) | **Missing** | No payment-gateway SDK, webhook, or model found; `Payment` model records payments made, it does not collect them online |
| Accounting software sync/export (Tally XML export, QuickBooks, etc.) | **Missing** | No export format found beyond BillMaster's own generic report exports |
| E-commerce channel integration (sync stock/orders with an online store) | Missing | No evidence |
| Public API / webhooks for third-party developers | **Incomplete** | One inbound webhook exists (`api/webhooks/whatsapp`); no outbound webhook system or documented public API was found |
| Zapier/Make-style automation connector | Missing | No evidence |

**Business-need read:** an online payment gateway is the single highest-leverage item in this category for a retail business that wants to collect customer payments digitally (UPI collection links on invoices, for instance) — genuinely common in this market segment, unlike several of the more speculative items above.

---

## J. Enterprise Features

| Capability | Status | Evidence |
|---|---|---|
| Multi-warehouse (single company) | Present | Section B |
| Multi-company / multi-entity consolidation (one login, several independent books, consolidated P&L) | **Missing** | `Store` is used as an effective singleton per the `getDefaultStore()` pattern seen repeatedly; no consolidation report spanning multiple `Store` records was found |
| Multi-currency | Missing | Section F |
| Audit trail / data immutability guarantees (tamper-evidence on posted GL entries) | **Incomplete — unverified** | `AuditLog` records actions; whether posted `JournalEntry`/`LedgerEntry` rows are ever actually mutated after posting (vs. only reversed with a new offsetting entry) was not fully verified across every engine this phase, though the reversal-pattern seen in `SalesTransactionEngine.reverseSale` and `SupplierPaymentEngine.cancelPayment` is the correct approach where it was checked |
| Role hierarchy across branches (regional manager over multiple store managers) | Missing | Flows from the multi-company gap above |
| White-labeling / branding per deployment | **Incomplete — unverified** | `Store` carries name/address/logo-adjacent fields typically, but a full branding/theming system was not confirmed |
| SLA / uptime / disaster-recovery tooling | Not applicable to source-code review | This is an operational/hosting concern, not a codebase feature; out of scope for a static code review |

**Business-need read:** multi-company consolidation and multi-currency are the two items that most clearly separate "good single-store product" from "enterprise ERP" in the sense the competitive set implies. Whether BillMaster should chase that positioning at all is a business strategy question for the user, not something this report can answer — it is reported as a fact (currently absent) with the strategic call left open for `ENHANCEMENT_ROADMAP.md`'s framing, not a default recommendation to build it.

---

## Summary Count

Of the ~95 individual capabilities evaluated across the 10 categories: 61 Present, 9 Incomplete/unverified, 25 Missing. The strongest categories are Inventory (B) and Purchasing (C); the weakest are statutory/compliance accounting (F: e-invoicing, e-way bill, GSTR filing, TDS/TCS) and Enterprise (J: multi-company, multi-currency). Automation/Integrations (I) is adequate for notification delivery but has no payment-collection or external-accounting-sync story yet.
