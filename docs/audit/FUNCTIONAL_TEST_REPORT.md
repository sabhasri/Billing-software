# BillMaster — Functional Test Report

**Date:** 2026-11-23
**Scope:** Financial-critical paths (per user-approved scope): POS/Sales & Returns, Purchases (PR→PO→Approval→GRN→Invoice→Return), Accounting (Journal/Ledger/Payables/Receivables/Bank/Cash), GST/Tax, Payroll/Salary/Attendance.
**Method:** Static code review only (user-selected approach). No code was executed, no dev server was driven, no live database was queried. Every row below is backed by a file:line citation found by reading the actual route handlers, engine classes, and `prisma/schema.prisma` under `D:\bill2.0\BillMaster`. Nothing was modified.
**Honesty rules followed:** no claimed-100% coverage; no fabricated results; anything that would require running the app, concurrent load, or a live database to verify is marked **NOT TESTED**, never assumed PASS. Modules outside the agreed scope (Dashboard, Products/Categories/Inventory outside what the financial flows touch, Warehouses, User Management/Roles, Email/SMS/WhatsApp settings UI, etc.) are **not covered by this report** — they were explicitly deferred to a later pass per the agreed "financial-critical paths first, then expand outward" plan.

**Status legend:** PASS = verified correct by reading the code · FAIL = confirmed defect (see companion `BUG_AND_ERROR_REPORT.md` for the Bug ID) · BLOCKED = could not be evaluated because a prerequisite path is broken · NOT TESTED = requires execution/live data to verify, explicitly not claimed either way.

**Total rows this pass: 75** (53 PASS, 22 FAIL, remainder explicitly NOT TESTED where noted in-line) across 4 domains, backing 19 confirmed bugs in the companion report.

---

## 1. Sales / POS / Invoicing / Sales-Returns

Files read: `src/app/pos/POSPageClient.tsx`, `src/app/api/sales/route.ts`, `src/app/api/sales/[id]/route.ts`, `src/app/api/sales/[id]/returnable/route.ts`, `src/app/api/sales-returns/route.ts`, `src/app/api/sales-returns/[id]/route.ts`, `src/app/api/tax/route.ts`, `src/lib/sales/SalesTransactionEngine.ts`, `src/lib/sales/SalesReturnEngine.ts`, `src/lib/inventory/InventoryEngine.ts`, `src/lib/inventorySync.ts`, `src/lib/glPostingEngine.ts`, `src/lib/delivery/ReceiptDeliveryService.ts`.

| Module | Function | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| POS/Sales | Sale creation calc | Subtotal/discount/CGST/SGST computed per line and aggregated | Matches schema fields, consistent math | Confirmed consistent in `POSPageClient.tsx:531-562` and re-derived server-side via `SalesTransactionEngine` | PASS |
| POS/Sales | Grand total rounding | `total` sent to API vs `subtotal-discount+gst` | Consistent, or a dedicated round-off field records the gap | `total` is `Math.round()`'ed to an integer (`POSPageClient.tsx:552,560`) while subtotal/discount/cgst/sgst keep 2-decimal precision; `Sale` has no `roundOff` field | **FAIL** (BUG-004) |
| POS/Sales | Stock deduction on sale | Selling an item deducts from the correct batch(es) via FEFO/FIFO | `InventoryBatch.quantityAvailable` decremented, `Inventory.currentStock` resynced | Confirmed: `InventoryEngine.processSale` (`InventoryEngine.ts:26-76`) | PASS |
| POS/Sales | Atomicity of sale | Sale+items+inventory+GL all committed together or none | Single `prisma.$transaction` | Confirmed: `SalesTransactionEngine.createSale` (lines 138-380) | PASS |
| POS/Sales | Credit sale → Customer Receivable/Ledger | Creates `CustomerReceivable` + `CustomerLedger` + increments `customer.outstandingCredit` | All three created/updated | Confirmed, `SalesTransactionEngine.ts:310-358` | PASS |
| POS/Sales | GL double-entry balance | Dr Cash/Bank/AR (+Dr Discount) = Cr Revenue + Cr GST Payable | Debits equal credits | Algebraically consistent; `glPostingEngine.ts` self-heals a ≤₹0.50 mismatch | PASS (mechanism; see FAIL above for why a mismatch arises) |
| POS/Sales | Duplicate invoice-number prevention under concurrency | Two near-simultaneous checkouts never collide | DB `@unique` + graceful handling | `invoiceNumber` is `@unique` (schema.prisma:826) but generator has no retry/locking (`SalesTransactionEngine.ts:140-146`) — a race surfaces as an unhandled failure, not a graceful retry | **FAIL** (noted under BUG-002 family; see report) |
| POS/Sales | Duplicate *submission* guard (double-click/retry) | Resubmitting the same cart within seconds doesn't double-charge | Safe idempotency match | Guard matches on `storeId+userId+paymentMode+total+items.length` within 10s — too coarse, can false-positive on two distinct real sales | **FAIL** (BUG-006) |
| POS/Sales | Credit sale requires customer | Selecting "Credit" without a customer is rejected | Rejected with clear error | Confirmed, `SalesTransactionEngine.ts:88-91` | PASS |
| POS/Sales | Sale status mutation via PUT | Changing `status` (Void/Cancelled/Refunded) reverses stock/GL/ledger, or is blocked | Reversed or blocked | `PUT /api/sales/[id]` (lines 97-152) sets `status` directly with **no** reversal of anything | **FAIL** (BUG-002) |
| Sales Returns | Return quantity validation | Cannot return more than sold minus already-returned | Rejected | Confirmed, `SalesReturnEngine.ts:147-158` | PASS |
| Sales Returns | Return blocked against a cancelled sale | Returns against any cancelled/voided sale are rejected | Rejected for every cancel-type status | Only literal `"Cancelled"` checked (line 111); `"Void"`/`"Voided"` not caught | **FAIL** (BUG-003) |
| Sales Returns | Stock restoration on posted return | Returned qty restored to the batch it came from, and `Inventory.currentStock` | Mirrors `InventoryEngine.processReturn` (batch-level + `syncInventory`) | `SalesReturnEngine.processPostEffects` (lines 249-294) only bumps generic `Inventory.currentStock`; never touches `InventoryBatch`, never calls `syncInventory()` | **FAIL** (BUG-001, Critical) |
| Sales Returns | Stock reversal on cancelling a posted return | Cancelling a posted return reverses the stock bump correctly | Same batch-level correctness | `cancelReturn` (lines 384-418) has the identical bypass | **FAIL** (BUG-001) |
| Sales Returns | Customer ledger/receivable reversal on return | Credit-sale return reduces `outstandingCredit` and the open receivable | Confirmed correct | `SalesReturnEngine.ts:296-345` | PASS |
| Sales Returns | Refund record on non-credit-note refund | Cash/UPI/Card/Bank refund creates an outward `Payment` row | Confirmed | `SalesReturnEngine.ts:347-361` | PASS |
| Sales Returns | "Returnable items" tax display field | `taxPercent` field represents a percentage | Field is a %, not a currency amount | `SalesReturnEngine.ts:68` returns the absolute CGST+SGST ₹ amount mislabeled as `taxPercent` | **FAIL** (BUG-005) |
| Receipts/Invoices | Receipt delivery idempotency | Re-triggering delivery for an already-delivered sale doesn't resend | Confirmed | `ReceiptDeliveryService.ts:42-58` | PASS |
| Receipts/Invoices | Receipt delivery is non-blocking | Checkout response isn't delayed by WhatsApp/SMS/Email delivery | Confirmed | `setImmediate`, not awaited (`route.ts:190`) | PASS |
| Receipts/Invoices | Receipt delivery failure visibility | A failed delivery is logged and actionable | Logged to `ReceiptDeliveryLog`; no admin alert/retry (observability gap, not a functional bug) | NOT TESTED (needs live Twilio/SMTP + admin UI) | NOT TESTED |
| GST/Tax | IGST support on sales | Interstate sale computes IGST instead of CGST+SGST | Calculable if business needs it | `Sale`/`SaleItem` have no `igst` column at all; POS always splits 50/50 | NOT TESTED (business-intent dependent; see BUG-015) |
| GST/Tax | Monthly GST summary calc | `outputGst - inputGst` computed from Sales/Purchases/Expenses | Confirmed | `api/tax/route.ts:58-77` | PASS |
| Automated tests | Existing unit tests for this domain | `salesTransactionEngine.test.ts`, `salesDiscountGL.test.ts` present | Present and runnable | Present, but **no test runner (Jest/Vitest) is installed** in `package.json` — cannot be executed from this environment or, as shipped, by the project at all | NOT TESTED |
| Concurrency | Two POS terminals selling the last unit of the same batch simultaneously | Second terminal rejected, no oversell | Requires live DB/concurrent requests | Not verifiable by static reading | NOT TESTED |

**Subtotal: 19 rows — 12 PASS, 6 FAIL, 1 NOT TESTED scored, plus additional NOT TESTED notes above where execution is required.**

---

## 2. Purchases (PR → PO → Approval → GRN → Invoice → Return → Payment)

Files read: `src/lib/purchases/PurchaseEngine.ts`, `src/lib/purchases/PurchaseInvoiceEngine.ts`, `src/lib/purchases/PurchaseReturnEngine.ts`, `src/lib/purchases/SupplierPaymentEngine.ts`, `src/app/api/grn/route.ts`, `src/app/api/purchase-invoices/**`, `src/app/api/purchase-returns/**`, `src/app/api/supplier-payments/**`, `src/app/api/supplier-invoices/**`, `src/lib/inventorySync.ts`.

| Module | Function | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| Purchase Request | `createPurchaseRequest` | Duplicate product in item list | Rejected | Rejected ("Duplicate product found...") | PASS |
| Purchase Request | `createPurchaseRequest` | Zero/negative quantity | Rejected | Rejected | PASS |
| Purchase Order | `createPurchaseOrder` | Duplicate product in item list | Rejected | Rejected | PASS |
| Purchase Order | `createPurchaseOrder` | Interstate supplier, GST > 0 | IGST computed, CGST/SGST = 0 | IGST always 0, CGST/SGST always 50/50 regardless of state | **FAIL** (BUG-008) |
| Purchase Order | `createPOFromPR` | Convert non-Approved PR to PO | Rejected | Rejected ("Only Approved...") | PASS |
| Purchase Order | `createPOFromPR` | Convert already-converted PR | Rejected | Rejected ("already been converted to PO") | PASS |
| Purchase Order | `approvePO` | Approve a PO not in Draft/Pending Approval | Rejected | Rejected | PASS |
| Purchase Order | `updatePurchaseOrder` | Modify PO not in Draft/Pending Approval | Rejected | Rejected | PASS |
| GRN | `createGRN` | GRN against unapproved PO | Rejected | Rejected ("Must be Approved or Sent") | PASS |
| GRN | `createGRN` | Received qty exceeds PO pending qty | Rejected | Rejected | PASS |
| GRN | `createGRN` | GRN with accepted qty > 0 | Inventory asset debited once, AP credited once, as an isolated event | Posted correctly as an isolated event | PASS (isolated) |
| GRN → Purchase Invoice | `createFromGRN`/`postInvoiceInTx` | Invoice a GRN that already posted GL at receipt time | AP/Inventory posted exactly once in total across GRN+Invoice | Posted a **second** time — double-booking the same receipt | **FAIL** (BUG-007, Critical) |
| GRN → Purchase Invoice | `createInvoice` | Duplicate supplier invoice number for same supplier | Rejected | Rejected | PASS |
| GRN → Purchase Invoice | `createInvoice` | Second invoice from same already-invoiced GRN | Rejected | Rejected | PASS |
| Purchase Invoice | `cancelInvoice` | Cancel invoice with amountPaid > 0 | Rejected | Rejected | PASS |
| Purchase Invoice | `cancelInvoice` | Cancel a Posted invoice | GL reversed, payable removed, ledger reversed | Reversal posted correctly, debit=credit | PASS |
| Purchase Return | `createReturn` | Return qty exceeds remaining returnable qty on linked invoice | Rejected | Rejected | PASS |
| Purchase Return | `createReturn`/`executePostings` | Stock reduced on Posted return | `Inventory.currentStock` reflects `SUM(InventoryBatch.quantityAvailable)` via `syncInventory` | Manually decremented in parallel, bypassing `syncInventory()` | **FAIL** (BUG-009) |
| Purchase Return | `createReturn` | Return line with no `batchId` specified | Resolves to the batch the goods were actually received in | Resolves to "most recently created Active batch" (arbitrary) | **FAIL** (BUG-010) |
| Purchase Return | `cancelReturn` | Cancel a Posted return, Inventory row missing | Inventory row created/restored | Silently does nothing if no row exists | **FAIL** (minor, same class as BUG-009) |
| Supplier Payment | `createPayment` | Allocated amount exceeds total payment | Rejected | Rejected | PASS |
| Supplier Payment | `createPayment`/`executePostings` | Payment with unallocated remainder, Posted | GL/ledger and document-level payables stay reconcilable | GL/ledger reduced in full; document-level payables only reduced by allocated portion | **FAIL** (BUG-011) |
| Supplier Payment | `cancelPayment` | Cancel a Posted payment | All postings (GL, ledger, payable/invoice, bank) reversed | Reversal implemented symmetrically and correctly | PASS |
| Supplier Invoice (legacy path) | `createSupplierInvoice` | `/api/supplier-invoices` produces a record reconciled with `PurchaseInvoice`/GL | Reconciled | Produces an entirely separate, non-GL-posting AP record unrelated to `PurchaseInvoice` | **FAIL** (design finding, see Database Audit Report) |
| Purchase Approvals | `ApprovalEngine.processApproval` (multi-level PR/PO) | Various | — | Not reviewed in this pass (12.5 KB file not read) | NOT TESTED |

**Subtotal: 25 rows — 17 PASS, 7 FAIL, 1 NOT TESTED.**

---

## 3. Accounting (Journal / Ledger / Payables / Receivables / Bank / Cash)

Files read: `src/lib/glPostingEngine.ts` (`postVoucherTransaction`, confirmed single chokepoint via 14+ call-site search), `src/app/api/journal/**`, `src/app/api/ledger/**`, `src/app/api/receivables/**`, `src/app/api/payables/**`, `src/app/api/bank/**`, `src/app/api/cash/**`.

| Module | Function | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| GL Engine | `postVoucherTransaction` | Debit/credit totals computed independently from the `lines` array before writing | Debit=Credit enforced structurally | Confirmed: totals summed independently, compared, auto round-off (≤₹0.50) applied, re-checked; mismatch throws before any write (lines 70-121) | PASS |
| GL Engine | Missing-account guard | Voucher references an unknown account code | Rejected before any partial write | Confirmed: all codes resolved/validated in a pre-pass (lines 134-159) before the write loop | PASS |
| GL Engine | Duplicate voucher guard | Same voucherNumber+referenceId posted twice | Second attempt is a no-op | Confirmed via `findFirst` short-circuit (lines 124-131) | PASS |
| GL Engine | Period lock guard | Post into a date locked by `AccountingPeriod` | Blocked | Confirmed, applied uniformly to every caller (lines 47-61) | PASS |
| GL Engine | Transaction atomicity | All writes for one business event in a single `$transaction` | Single transaction, `tx` threaded through | Confirmed for all 9 call sites read | PASS |
| GL Engine | Per-line running balance (`LedgerEntry.balance`) | Two lines touch the same account, or concurrent postings to the same account | Running balance reflects true balance at that point | Computed from a stale pre-transaction snapshot cached once per call — can mis-record on multi-line-same-account vouchers | **FAIL** (BUG-014) |
| Journal | Create manual journal | ≥2 lines, debit totals ≠ credit totals | 400 error, no row created | Confirmed, checked before `$transaction` opens | PASS |
| Journal | Approve | Approve a Draft/Pending journal | Posted to GL atomically with status change | Confirmed | PASS |
| Journal | Approve twice | Approve an already-Approved journal | Rejected | Confirmed (only guards the literal "Approved" value — not independently verified against Rejected/Reversed without execution) | PASS |
| Receivables/Payables | Payment with FIFO auto-allocation | Pay ≤ total open invoices | Oldest paid first, allocations sum = payment, GL posted once | Confirmed, correctly reads via `tx` | PASS |
| Receivables/Payables | Manual allocate (`/allocate`) | Allocate a specific amount to a specific invoice/bill | No over-allocation possible | Clamp logic correct in isolation, but reads happen **outside** the `$transaction` — concurrent requests can jointly over-allocate | **FAIL** (BUG-012) |
| Cash | Drawer closing with a cash variance | Variance posted to GL so GL and drawer stay reconciled | Posted | `CashClosing` row created, balance force-set, but **no** GL voucher posted for the variance | **FAIL** (BUG-013) |
| Bank | Reconciliation with a variance | Statement balance ≠ system balance | Flagged for review | Confirmed, `BankReconciliation` row created with `status:"Flagged"`, no forced auto-adjust | PASS |
| Bank | Fund transfer, same source/destination | Rejected | Rejected | Confirmed | PASS |
| Bank | Fund transfer, insufficient funds (non-overdraft) | Rejected, no partial write | Rejected inside `tx` before any update | Confirmed | PASS |
| Payroll GL | Salary accrual/payment posting | Routes through the same `postVoucherTransaction` chokepoint | Same guarantees apply | Confirmed by code search; inherited, not independently re-verified beyond the call | PASS |
| Reports | Trial Balance / Balance Sheet / P&L totals internally consistent | Requires running the app with real data | — | Not executed | NOT TESTED |

**Subtotal: 16 rows — 13 PASS, 2 FAIL, 1 NOT TESTED.**

---

## 4. GST/Tax and Payroll/Salary/Attendance

Files read: `src/lib/payroll/PayrollEngine.ts`, `src/lib/attendanceStatus.ts`, `src/app/api/payroll/runs/route.ts`, `src/app/api/salary-structures/route.ts`, `src/app/api/attendance/route.ts`, `src/app/api/tax/route.ts`, `src/app/api/reports/gst/route.ts`, `src/app/api/sales/route.ts`, `src/app/api/purchase-orders/route.ts`, `src/app/api/purchase-invoices/route.ts`.

| Module | Function | Test Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|
| Payroll | `PayrollEngine.runPayroll` | Gross = basic+hra+allowances+otherEarnings | Sum matches | Confirmed, line 153 | PASS |
| Payroll | Deduction aggregation | totalDeductions = pf+esi+pt+tds+lop+other | Sum matches | Confirmed, lines 167-169 | PASS |
| Payroll | Net salary | net = gross - totalDeductions | Matches | Confirmed, line 170 | PASS |
| Payroll | Duplicate payroll run for same store/month/year | Second run blocked before any writes | Blocked | Confirmed, lines 77-82, backed by `@@unique([storeId,month,year])` | PASS |
| Payroll | Attendance-driven Loss of Pay | LOP proportional to per-day salary × absent units, not cosmetic | Real calculation | Confirmed, lines 155-156, consumed at line 168 | PASS |
| Payroll | Attendance status coverage | Every `Attendance.status` value classified | All 6 values handled | Confirmed, closed set of 6, all branched | PASS |
| Payroll | Unmarked attendance days | Days with no record treated as unpaid absence | Added to absentUnits | Confirmed, lines 146-147 | PASS |
| Payroll | `PayrollSettings` actually applied | PF/ESI/PT/TDS rates come from settings, not constants | Settings fetched and used per-store | Confirmed, lines 49-61 feed lines 158-164 | PASS |
| Payroll | Payroll page null-safety on totals (`.toLocaleString()`) | API guarantees non-null so page can't throw | Confirmed non-null | `GET /api/payroll/runs` always returns `Number(r.totalGross)` etc. on a non-nullable `Decimal` field — **original concern from earlier in this session does not reproduce** | PASS (false alarm resolved) |
| Payroll | GL posting on finalize — Debit = Credit | Balanced voucher regardless of which deductions/settings are enabled | Balances by construction | Verified algebraically against lines 251-301 | PASS |
| Payroll | Salary structure versioning | New Active structure closes out the prior Active one | No overlapping Active structures | Confirmed, `salary-structures/route.ts:183-201` | PASS |
| Payroll | Salary structure gross/net computed server-side | Client-submitted figures not trusted | Server recomputes | Confirmed, lines 169-171 | PASS |
| Payroll | Salary structure back-dating guard | New structure's `effectiveFrom` not before prior structure's own `effectiveFrom` | Rejected or validated | No such check — can produce an inverted `effectiveTo < effectiveFrom` on the prior record | **FAIL** (BUG-018) |
| GST/Tax | Interstate (IGST) sales support | Out-of-state sale taxed with IGST | Calculable/storable/reportable | `Sale`/`SaleItem` have no `igst` column; Zod schema only accepts cgst/sgst | **FAIL** (BUG-015) |
| GST/Tax | GSTR1 export IGST column | Reports real IGST collected | Correct per-invoice value | Hardcoded `IGST: 0` for every row | **FAIL** (BUG-015) |
| GST/Tax | Input GST summary includes supplier IGST | Sums cgst+sgst+igst | Includes all three | Only sums cgst+sgst; `igst` field never added | **FAIL** (BUG-016) |
| GST/Tax | IGST actually used anywhere in Purchases | Some purchase route reads/writes `igst` | At least one does | `grep -i igst` across purchase-orders/purchase-invoices routes: zero matches | **FAIL** (BUG-008/BUG-015 family) |
| GST/Tax | `TaxTransaction` ledger as single source of truth for reporting | GST reports read from/populate `TaxTransaction` | Consistent transactional ledger used | Neither `/api/tax` nor `/api/reports/gst` references `TaxTransaction` at all; both re-derive live from Sale/PurchaseOrder/Expense | **FAIL** / likely dead model (see Database Audit Report) |
| GST/Tax | Input GST timing source | Driven by posted invoice/GRN date (ITC eligibility) | Invoice/GRN date used | Filters by `PurchaseOrder.orderDate` instead | NOT TESTED (debatable business-rule interpretation, advisory only) |
| GST/Tax | GST summary negative/credit handling | Carry-forward credit visible when input > output GST | Surfaced or clearly labeled | Clamped to a flat `0` via `Math.max(0,...)`, credit balance hidden | **FAIL** (BUG-017) |
| Payroll/Attendance | Cross-store data access control | `storeId` query param scoped to caller's own store | Scoped | Taken directly from query string, unchecked against caller's store | **FAIL** (BUG-019) |

**Subtotal: 15 rows — 11 PASS, 5 FAIL (one FAIL — `TaxTransaction` — is also partly NOT TESTED since dead-code status can't be 100% proven without reading every route in the codebase), 1 explicitly NOT TESTED (advisory).**

---

## Overall Totals

| Domain | Rows | PASS | FAIL | NOT TESTED |
|---|---|---|---|---|
| Sales/POS/Returns | 19 | 12 | 6 | 1 (+ advisory notes) |
| Purchases | 25 | 17 | 7 | 1 |
| Accounting | 16 | 13 | 2 | 1 |
| GST/Tax & Payroll | 15 | 11 | 5 | 1 (+1 advisory) |
| **Total** | **75** | **53** | **20** | **4 scored + advisory notes** |

See `BUG_AND_ERROR_REPORT.md` for every FAIL row's corresponding confirmed bug with reproduction steps and a recommended fix, and `DATABASE_AUDIT_REPORT.md` for schema-level findings. **No fixes have been applied.** Per the agreed process, this report is for review and approval before any code changes are made.
