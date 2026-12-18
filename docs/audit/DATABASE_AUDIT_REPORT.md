# BillMaster — Database Audit Report

**Date:** 2026-11-23
**Scope:** `prisma/schema.prisma` (full file read, 2385 lines) plus the application code paths that write to the models relevant to the agreed financial-critical scope (Sales/POS/Returns, Purchases, Accounting, GST/Tax, Payroll). This report covers schema-level design, constraints, relationships, and cross-model consistency — functional/workflow bugs that happen to involve the database are in `BUG_AND_ERROR_REPORT.md` and cross-referenced here where relevant.
**Method:** Static review only — no live database was queried, no migration was run. Models outside the financial-critical scope (e.g. full detail on Warehouses, User/Role/Permission, email/SMS/WhatsApp settings beyond what Sales touches) were read but not deeply cross-checked against their application code in this pass.

---

## 1. Positive findings (constraints and design that work as intended)

- UUID primary keys and consistent snake_case `@map(...)` column naming throughout.
- Store-scoped uniqueness (`@@unique([storeId, ...])`) is used consistently as the multi-tenancy boundary pattern across most business documents.
- Almost every monetary field across the ~70 models declares an explicit `@db.Decimal(precision, scale)` (commonly `(12,2)` or `(14,2)`) — the two exceptions found are detailed in §3 below.
- `PayrollRun.@@unique([storeId, month, year])` (line 2289) is both declared and correctly enforced in application code (`PayrollEngine.ts:77-82` checks for an existing row and throws before creating a new one) — a genuine positive finding, constraint and app logic agree.
- `Sale.invoiceNumber` and `SupplierInvoice.invoiceNumber`/`PurchaseInvoice.invoiceNumber` all carry `@unique` constraints, giving a hard backstop against duplicate invoice numbers even where the application-level number generator has no locking (see BUG-002 family in the Bug Report for the consequence of that gap: an unhandled failure rather than a graceful retry, not a duplicate).
- `PurchaseInvoice` has a compound `@@unique([storeId, supplierId, supplierInvoiceNumber])` (line 2031) correctly preventing the same supplier's invoice number from being recorded twice for the same store.
- `src/lib/inventorySync.ts` explicitly documents and enforces the invariant `Inventory.currentStock == SUM(InventoryBatch.quantityAvailable)`, and is called correctly by the Sale, Purchase (GRN), Adjustment, and Transfer paths in `InventoryEngine.ts`. The dual `Inventory`/`InventoryBatch` design is sound by itself — see §4 for where it's bypassed.
- The GL posting chokepoint (`glPostingEngine.ts`, `postVoucherTransaction`) structurally enforces Total Debit = Total Credit on every voucher before any row is written (auto-heals ≤₹0.50 rounding, throws otherwise), and is confirmed as the single call path used by 14+ call sites across Sales, Purchases, Payroll, Journal, Bank, and Cash. This is the central financial-integrity guarantee named in the audit's Phase 7, and it holds structurally, not just by convention.

---

## 2. Confirmed schema-level asymmetry: IGST support

`Sale`/`SaleItem` declare `cgst`/`sgst` fields but **no `igst` field at all** (models around schema.prisma lines 823-879). `PurchaseOrder`, `PurchaseInvoice` (line 2008), and `PurchaseReturn` (line 1898) all declare `cgst`/`sgst`/`igst`.

This is not merely a schema oddity — it was traced all the way through the application code (see `BUG_AND_ERROR_REPORT.md` BUG-008 and BUG-015):
- On the Purchases side, the `igst` column exists but is **never populated** by any creation path found (`PurchaseEngine.ts`, `PurchaseInvoiceEngine.ts`, `PurchaseReturnEngine.ts` all hardcode `igst: 0`/`totalIgst = 0`).
- On the Sales side, there is no column to populate at all, and the POS checkout UI always splits GST 50/50 into CGST/SGST regardless of customer/store state.

Taken together, this suggests the entire application may currently assume single-state (intrastate-only) operation, with Purchases having a half-built IGST column that nothing uses and Sales never having been given one at all. **This needs your confirmation**: if the business only ever transacts within one state, this is a non-issue (dead/unnecessary columns on the Purchases side, correctly-absent on the Sales side). If interstate transactions do or will occur, this is a compliance gap on both sides that needs a real fix, not just filling in the existing column.

---

## 3. Confirmed schema inconsistency: missing `@db.Decimal` precision/scale on `SalaryStructure`

```
prisma/schema.prisma:2242-2251
basicSalary      Decimal   @default(0) @map("basic_salary")
hra              Decimal   @default(0) @map("hra")
allowances       Decimal   @default(0) @map("allowances")
otherEarnings    Decimal   @default(0) @map("other_earnings")
grossSalary      Decimal   @default(0) @map("gross_salary")
pfDeduction      Decimal   @default(0) @map("pf_deduction")
profTaxDeduction Decimal   @default(0) @map("prof_tax_deduction")
otherDeductions  Decimal   @default(0) @map("other_deductions")
totalDeductions  Decimal   @default(0) @map("total_deductions")
netSalary        Decimal   @default(0) @map("net_salary")
```

None of these declare `@db.Decimal(p,s)`, so Postgres/Prisma falls back to an unconstrained `numeric`. This stands out specifically because the near-identical fields on `Payslip` **do** declare `@db.Decimal(12,2)` (lines 2305-2317), and `PayrollRun`'s totals declare `@db.Decimal(14,2)` (lines 2276-2278) — i.e. every *downstream* record derived from a salary structure is properly constrained, but the source-of-truth `SalaryStructure` record itself is not. This is a real, confirmed schema inconsistency (not a logic bug) — a latent risk of unexpected rounding/precision drift or oversized values being silently accepted on `SalaryStructure` specifically.

**Recommended fix:** Add explicit `@db.Decimal(12,2)` to match `Payslip`, via a Prisma migration.

---

## 4. Confirmed design risk: dual inventory-tracking system, sound in principle, bypassed by two real code paths

The `Inventory` (aggregate per product+warehouse) vs. `InventoryBatch` (authoritative batch/FEFO detail) split is a legitimate, common ERP pattern, and `src/lib/inventorySync.ts`'s `syncInventory()` correctly implements and documents the invariant that should hold between them. However, two confirmed live code paths write to `Inventory.currentStock` directly without going through `syncInventory()` or updating the batch they should be tied to:

- **Sales Returns** (`SalesReturnEngine.processPostEffects`/`cancelReturn`) — see BUG-001 (Critical) in the Bug Report. The aggregate is bumped but the batch is never credited, so the next unrelated stock operation silently erases the returned stock.
- **Purchase Returns** (`PurchaseReturnEngine.executePostings`/`cancelReturn`) — see BUG-009 (High) in the Bug Report. Both the aggregate and a batch are updated by hand, in parallel, rather than one being derived from the other — currently self-consistent only by coincidence of both changing by the same amount.

Both are confirmed via direct comparison against the correctly-implemented reference case (`InventoryEngine.processSale`/`processReturn`, used by the Sale and GRN paths). Recommend auditing every other direct `tx.inventory.update`/`tx.inventoryBatch.update` call site in the codebase for the same pattern once these two are fixed — this audit's scope only covered the Sales-Returns and Purchase-Returns call sites specifically.

---

## 5. Confirmed architectural duplication: two non-reconciled "supplier/purchase invoice" models

Two separate models exist for what is conceptually the same business document:

- **`SupplierInvoice`/`SupplierInvoiceItem`** (schema.prisma ~1825-1871): `cgst`/`sgst` only (no `igst`), relations only to `Store`/`Supplier`. Created by `PurchaseEngine.createSupplierInvoice`, wired to `POST /api/supplier-invoices`. This path posts **no GL voucher at all** and does not touch `supplier.outstandingPayable`.
- **`PurchaseInvoice`/`PurchaseInvoiceItem`** (schema.prisma ~1989-2063): richer — `cgst`/`sgst`/`igst`, `freightCharges`, `otherCharges`, `roundOff`, `grandTotal`, and relations to `GoodsReceiptNote`, `PurchaseOrder`, `PurchaseReturn[]`, `SupplierLedger[]`, `SupplierPayable[]`, `SupplierPaymentAllocation[]`. Created by `PurchaseInvoiceEngine`, wired to `POST /api/purchase-invoices[/from-grn]`. This is the actively-developed, fully GL-integrated path, and almost certainly the one the Purchases → Invoices UI page posts to.

No UI page under `src/app/purchases/*` was found calling the `SupplierInvoice` path in this review, suggesting `/api/supplier-invoices` may be orphaned legacy code — **this is not confirmed**, since frontend fetch calls were not exhaustively traced across the whole app. Either way, as long as both routes remain live and callable, they represent two independent, non-reconciled "amount owed to this supplier" records. See DESIGN-001 in the Bug Report. Recommend: confirm which model is canonical, then either remove the other or wire it to the same GL/ledger posting the canonical one uses.

Separately — and more serious, because it's confirmed rather than suspected — the live GRN→Invoice flow using the *canonical* `PurchaseInvoice` model **double-posts** the GL/ledger/payable entry for the same goods receipt (GRN posts it once at receipt time, invoice creation posts it again). See BUG-007 (Critical) in the Bug Report; this is a workflow bug with a database consequence (duplicated `JournalEntry`/`LedgerEntry`/`SupplierPayable` rows), not a schema defect — the schema itself is fine, the application logic double-uses it.

---

## 6. Confirmed redundant/duplicate-looking fields: `PurchaseReturnItem`

```
prisma/schema.prisma:1920-1946 (model PurchaseReturnItem)
quantity         Int      @default(0)
quantityReturned Decimal  @default(0.00) @db.Decimal(12, 3)
purchasePrice    Decimal  @default(0.00) @db.Decimal(14, 2)
unitPrice        Decimal  @default(0.00) @db.Decimal(14, 2)
total            Decimal  @default(0.00) @db.Decimal(14, 2)
lineTotal        Decimal  @default(0.00) @db.Decimal(14, 2)
gstRate          Decimal  @default(0.00) @db.Decimal(5, 2)
taxPercent       Decimal  @default(0.00) @db.Decimal(5, 2)
```

Three field pairs look redundant (`quantity`/`quantityReturned`, `purchasePrice`/`unitPrice`, `total`/`lineTotal`), plus a fourth near-duplicate (`gstRate`/`taxPercent`). Confirmed in code: the live, actively-used `PurchaseReturnEngine.createReturn` populates **both** halves of each pair with the same value, so they're redundant-but-consistent in the path that actually runs today. However, the separate, apparently-dead `PurchaseEngine.createPurchaseReturn` method (see DEAD-CODE-001 in the Bug Report) only populates the "old" half of each pair (`quantity`, `total`, `purchasePrice`, `gstRate`), leaving `quantityReturned`/`lineTotal`/`unitPrice`/`taxPercent` at their schema defaults of `0` — meaning if that dead code were ever accidentally resurrected or wired to a new route, it would silently under-report half the columns on every return line it creates.

**Recommended fix:** Once DEAD-CODE-001 is resolved (confirm dead, then remove), consider collapsing each redundant pair into a single field via a migration, to remove the risk entirely rather than just documenting it.

---

## 7. Confirmed: `TaxTransaction` model appears to be unused dead schema

```
prisma/schema.prisma:1744-1762 (model TaxTransaction)
```

Fully modeled with a generic `referenceType`/`referenceId` design and indexes on `storeId`, `referenceType`, `referenceId`, and `taxPeriod` — clearly designed to be the canonical, queryable tax ledger across all document types. However, across every GST-relevant route read in this audit (`tax/route.ts`, `reports/gst/route.ts`, `sales/route.ts`, `sales-returns/route.ts`, `purchase-orders/route.ts`, `purchase-invoices/route.ts`, `purchase-returns/route.ts`) there is **no reference to it at all** — not a single create or read. Both GST-reporting endpoints instead re-derive GST live by re-querying `Sale`/`PurchaseOrder`/`Expense` directly each time.

This cannot be called 100% proven dead without reading every remaining route in the codebase (routes outside the financial-critical scope of this pass were not checked) — flagged as a strong candidate for dead/unused infrastructure, not a certainty. If confirmed dead in a later pass, recommend either wiring GST reporting to actually use it (which would also fix BUG-016's omission bug structurally, since a single ledger table is harder to under-sum than three separately-maintained ad-hoc aggregations) or removing it.

---

## 8. Confirmed: three independently-tracked "amount owed to supplier" figures, provably divergent given BUG-007

Three separate places track "how much is owed to this supplier":
1. `Supplier.outstandingPayable` — a denormalized running total on the `Supplier` row itself, incremented directly by `PurchaseEngine.createGRN`.
2. `SupplierLedger` — a running-balance ledger, written by both the GRN path and the `PurchaseInvoiceEngine`/`SupplierPaymentEngine` paths independently.
3. `SupplierPayable`/`PurchaseInvoice.outstandingAmount` — per-document outstanding balances, written by `PurchaseInvoiceEngine`/`SupplierPaymentEngine` but never touched by the GRN path.

Given the confirmed double-posting in BUG-007 (GRN posts once, Purchase Invoice posts again for the same receipt), these three numbers are now provably divergent in the normal GRN→Invoice flow for any store using this app in production — not merely a theoretical risk. Fixing BUG-007 should resolve this as a side effect, but it's worth independently verifying post-fix that all three figures reconcile for a sample of real GRN/invoice pairs.

**Update (2026-11-28):** BUG-007 has been fixed (see `BUG_AND_ERROR_REPORT.md`). `PurchaseEngine.createGRN` no longer touches `supplier.outstandingPayable` or `SupplierLedger` at all — only `PurchaseInvoiceEngine` does, via `SupplierLedgerEngine`, exactly once at invoice time. This resolves the three-way divergence described above going forward. A new GL account was added to support this: `GRN_CLEARING` (code `2010`, "GR/IR Clearing") in `accountingConstants.ts`/`defaultCOA.ts` — a temporary suspense account that GRN now credits instead of Accounts Payable, cleared when the matching Purchase Invoice is posted. This account's balance at any point in time represents "goods received, not yet invoiced" and should normally trend toward zero as invoices catch up with receipts; a persistently growing balance would indicate GRNs are piling up without matching invoices, which is now visible on the Chart of Accounts for the first time.

---

## 9. Confirmed: three independently-cached balance figures in Accounting, with at least one demonstrated to drift

`Account.currentBalance` (Chart of Accounts, updated by `glPostingEngine.ts`), `CashAccount.currentBalance`, and `BankAccount.currentBalance` (both updated by their own dedicated routes: `cash/transaction`, `cash/closing`, `bank/transfer`) are three independent cached running totals with no single reconciliation/recompute endpoint found that re-derives all three from their respective transaction histories and reports drift (`inventory/recalculate` has an analogous pattern for stock, but no GL/cash/bank equivalent was found under `api/accounts`, `api/cash`, or `api/bank`).

This is confirmed to already drift in at least one case: BUG-013 in the Bug Report shows `cash/closing` force-sets `CashAccount.currentBalance` on a variance without posting the corresponding GL voucher, so the Chart-of-Accounts Cash account and the operational cash-drawer balance silently diverge with no journal trail. Recommend adding a reconciliation/recompute endpoint for GL/cash/bank balances, in addition to fixing BUG-013 itself.

**Update (2026-11-28):** BUG-013 has been fixed (see `BUG_AND_ERROR_REPORT.md`). `cash/closing` now posts a GL voucher for the variance in the same transaction as the `CashAccount.currentBalance` update, using a new `CASH_OVER_SHORT` account (code `5700`) in `accountingConstants.ts`/`defaultCOA.ts`. This closes the one demonstrated drift case; the broader observation above — no single reconciliation/recompute endpoint re-derives and cross-checks all three cached balance figures (`Account.currentBalance`, `CashAccount.currentBalance`, `BankAccount.currentBalance`) against their own transaction histories — still stands as a design gap, since this fix keeps the two numbers in sync going forward rather than adding a way to detect if they ever drift for some other reason.

---

## 10. Process/design observations (not scored as bugs — flagged for your judgment)

- **Overpayments are not tied to any receivable/payable record.** In `api/receivables/payment/route.ts:115-139` and the payables equivalent, when a payment exceeds the sum of all open invoices/bills, the full payment amount is still posted to the GL (debit Cash/Bank, credit the AR/AP control account), but the customer's/supplier's outstanding balance is only decremented by the allocated portion. The unallocated excess reduces the AR/AP control account with no `CustomerReceivable`/`SupplierPayable` row to reconcile against — no "customer advance"/"supplier advance" account is used. This may be an intentional simplification; flagged for your judgment on whether a dedicated advance-received/advance-paid account should be used instead. Over time, in a business with frequent overpayments, the AR/AP control account balance can drift from the sum of individual document-level outstanding balances.
- **No DB-level `CHECK` constraint on allocation sums.** `CustomerPaymentAllocation`/`SupplierPaymentAllocation` rely entirely on application code to prevent the sum of a payment's allocations from exceeding the payment amount — there is no database constraint as a backstop. Combined with BUG-012 (the allocation race condition), this means the only protection against over-allocation currently has a confirmed gap. A DB-level constraint isn't straightforward for a "sum across rows" check in Postgres without a trigger, but worth considering alongside the BUG-012 fix.
- **`AccountingPeriod.isLocked` can be freely re-opened.** Any user holding `ledger.lock` permission can re-unlock a previously locked period (`api/ledger/periods/route.ts` POST performs no check for whether GL activity has occurred since locking). Likely intentional to support correction workflows, but means the lock is not a hard, auditor-grade control on its own — only the permission gate protects it.
- **`Payslip` doesn't persist the employer-PF amount actually posted at finalize time.** `PayrollEngine.finalizePayrollRun` computes `employerPfExpense` fresh from the *current* `PayrollSettings.pfEmployerRate` at finalization time, but this value is never stored on `Payslip`/`PayrollRun` — it only appears inside the generated `LedgerEntry` rows. If `pfEmployerRate` changes between draft generation and finalization, there's no employee-level record reconciling what employer PF was actually charged outside of manually reading the ledger. The GL entry itself is still balanced and correct — this is purely an auditability/traceability gap, not a financial-correctness bug.
- **Receipt-delivery credentials stored in plaintext columns.** `ReceiptDeliverySetting` (schema.prisma ~2152-2178) stores `twilioAuthToken` and `smtpPass` as plain `String` columns with no indication of application-level encryption. This was not cross-checked against the settings route code in this pass (outside the agreed financial-critical scope) — flagged for a follow-up security-focused pass rather than asserted as a confirmed vulnerability.

---

## Summary of schema-level findings

| # | Finding | Severity/Type | Cross-ref |
|---|---|---|---|
| 1 | Sale/SaleItem missing `igst` column; Purchases has it but never populates it | Compliance risk (High on Purchases, higher on Sales where the column doesn't exist) | BUG-008, BUG-015 |
| 2 | `SalaryStructure` monetary fields missing `@db.Decimal` precision/scale | Schema inconsistency | — |
| 3 | Dual `Inventory`/`InventoryBatch` tracking bypassed by Sales Returns and Purchase Returns | Critical/High data-integrity risk | BUG-001, BUG-009 |
| 4 | `SupplierInvoice` vs `PurchaseInvoice` — two non-reconciled models | Architectural duplication | DESIGN-001 |
| 5 | `PurchaseReturnItem` redundant field pairs, inconsistently populated by dead vs. live code | Latent risk if dead code resurfaces | DEAD-CODE-001 |
| 6 | `TaxTransaction` model likely entirely unused | Dead schema (unconfirmed) | BUG-016 (related) |
| 7 | Three divergent "amount owed to supplier" figures | Confirmed divergent given BUG-007 | BUG-007 |
| 8 | Three independently-cached GL/cash/bank balances, no reconciliation endpoint | Confirmed drift in one case | BUG-013 |
| 9 | Overpayment handling, allocation-sum CHECK constraint, period-lock re-opening, payslip PF traceability, plaintext delivery credentials | Process/design observations | — |

No destructive changes have been made. This report, together with `FUNCTIONAL_TEST_REPORT.md` and `BUG_AND_ERROR_REPORT.md`, is the complete deliverable for the financial-critical-paths-first scope you approved. Per the agreed process, the next step is your review and approval before any fixes are implemented.
