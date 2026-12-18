# BillMaster — Enhancement Roadmap (P0–P3)

**Status of this document: findings and recommendations only. No implementation has begun or should begin from this document alone.** Per the user's own instruction, Phase 5 (actual implementation) starts only after these findings are reviewed and specific items are approved — individually or in a batch. Nothing below is scheduled; it is prioritized and scoped so that an approval decision can be made efficiently.

**Priority definitions used below:**
- **P0 — Critical.** Either a statutory compliance gap that exposes the business to real regulatory risk, or an unresolved "unverified" item from the architecture review that could be a live security/stability risk and should be *confirmed* (and fixed if confirmed) before this product is trusted further in production.
- **P1 — Mandatory.** Expected baseline capability for a commercial billing/ERP product in this market; its absence is a real, frequently-cited reason a customer would choose a competitor.
- **P2 — Important.** Clear business value, meaningfully improves the product, but its absence is not a deal-breaker today.
- **P3 — Advanced/Enterprise.** Valuable only for a specific business profile or growth stage; should be built on actual demand signal, not speculatively.

Every item states required DB/API/frontend changes, dependencies, complexity, and testing needs so each can be approved or deferred independently. "Testing requirements" assume this engagement's standing constraint continues to apply (no execution environment available to this session) unless the user runs this phase differently — each item therefore explicitly states what a real test pass would need to cover even though this session cannot run it.

---

## P0 — Critical

### P0-1. Confirm and, if needed, add pagination on high-volume list endpoints
- **Current status:** Unverified. `GET` handlers seen this engagement (`sales`, `salary-structures`) use `findMany` with a `where` filter and no confirmed `take`/`skip`/cursor logic. Not confirmed across all ~180 route files.
- **Business purpose / why necessary:** A production retail business accumulates thousands of sales rows within months. An endpoint that returns the entire table on every page load will degrade response time and memory usage in direct proportion to data volume, eventually causing real page timeouts or crashes — a stability risk, not a cosmetic one.
- **Proposed solution:** Audit every `findMany` call behind a list-rendering page (sales history, inventory transactions, audit logs, customer/supplier ledgers being the highest-volume candidates) and add `take`/`skip` or cursor-based pagination with a sane default page size (e.g. 50), plus a total-count endpoint or `hasMore` flag for the frontend.
- **DB changes:** None required (pagination is a query-shape change, not a schema change), though an index on the most common sort/filter columns (`createdAt`, `storeId`) should be confirmed present.
- **API changes:** Add `page`/`pageSize` or `cursor` query params to each affected route; response shape gains `{ data, pageInfo }`.
- **Frontend changes:** Each affected list page needs "load more" / page-number UI and must stop assuming the full dataset arrives in one response.
- **Dependencies:** None blocking; can proceed independently of other items.
- **Complexity:** Medium — mechanically simple per-route, but the ~180-route surface means the audit itself (finding which routes actually need it) is the larger part of the work.
- **Testing requirements:** Load-test each affected endpoint with a seeded dataset of realistic multi-year volume (e.g. 50,000+ sales rows) and confirm response time and payload size stay bounded regardless of total row count. Cannot be executed from this session; needs the user's own environment or a staging deploy.

### P0-2. Confirm rate-limiting and CSRF protections on authentication and mutating routes
- **Current status:** Unverified absence. No rate-limiting middleware or explicit CSRF token mechanism was found in the files reviewed; this is not proof none exists elsewhere in the ~180-route surface.
- **Business purpose / why necessary:** `/api/auth/login` and `/api/auth/2fa/verify` without rate limiting are vulnerable to credential-stuffing/brute-force attempts. State-changing routes without CSRF protection are vulnerable to cross-site request forgery if a logged-in user's browser is tricked into issuing a request. Both are standard baseline protections for any product handling financial data.
- **Proposed solution:** First, confirm actual presence/absence (a focused review of `middleware.ts` if one exists, and of the auth routes specifically, which this phase's time budget did not reach). If genuinely absent: add a rate-limiter (even a simple in-memory or Redis-backed token-bucket keyed by IP+username) on auth routes, and add Next.js's built-in CSRF-safe patterns (same-site cookies plus an anti-CSRF token on state-changing form submissions, or confirm the app already relies entirely on JSON fetch with custom headers, which is not forgeable by a plain cross-site form the way a traditional cookie-auth POST is — this detail changes the actual risk level and must be confirmed, not assumed, before prioritizing a fix).
- **DB changes:** None, unless rate-limit state needs persistence across server restarts (a small `RateLimitBucket`-style table or a Redis instance).
- **API changes:** Middleware-level change, not a per-route rewrite.
- **Frontend changes:** None expected if implemented correctly.
- **Dependencies:** None.
- **Complexity:** Low-to-medium once the actual current state is confirmed; the confirmation step itself is the priority, not the fix.
- **Testing requirements:** Automated brute-force simulation against a staging login endpoint; CSRF proof-of-concept attempt from a separate origin. Cannot be executed from this session.

### P0-3. GST return filing support (GSTR-1 / GSTR-3B)
- **Current status:** Missing. `api/tax/route.ts` computes an internal output/input/net GST summary (confirmed, including this engagement's BUG-017 fix) but produces no government-format return.
- **Business purpose / why necessary:** Every GST-registered business must file GSTR-1 (outward supplies) and GSTR-3B (summary return with tax payment) periodically regardless of turnover. This is not an optional competitive feature — it's a statutory filing obligation that today BillMaster's own users must meet entirely outside the product (manually, or via a separate accountant tool), which undermines BillMaster's value as a complete billing/accounting system.
- **Proposed solution:** Build a GSTR-1/3B generation engine that aggregates `Sale`/`SalesReturn` (outward) and `PurchaseInvoice`/`PurchaseReturn` (inward, for 3B's ITC section) into the government's prescribed JSON schema (GSTN's published GSTR-1/3B JSON format), with a review screen before export, and an export/download of the filing-ready JSON (direct GSTN API filing is a further, separable step requiring GSP/ASP registration — out of scope for this item, worth flagging as a natural follow-on).
- **DB changes:** Likely a new `GstReturn` model to store generated-return snapshots (period, type, status: Draft/Filed, generated JSON, filed-on date) for audit trail purposes.
- **API changes:** New `api/tax/returns/gstr1`, `api/tax/returns/gstr3b` generation routes; a listing/history route.
- **Frontend changes:** New screen under Accounting or a new "GST Filing" section showing period selector, generated return preview, and export action.
- **Dependencies:** Requires accurate HSN/SAC codes per product/line (confirm `Product`/`SaleItem` carry this field — not confirmed this phase) since GSTR-1 requires HSN-wise summaries.
- **Complexity:** High — the government JSON schemas are detailed and specific, and getting the aggregation logic exactly right (place-of-supply rules, nil-rated/exempt handling, credit/debit note linkage) requires careful, correctness-first engineering very much in the spirit of this engagement's GL-bug fixes.
- **Testing requirements:** Validate generated JSON against the GSTN schema/sandbox if available; reconcile against a manually-prepared return for at least one real filing period before trusting it in production. Cannot be executed from this session.

### P0-4. Verify three-way-match enforcement (PO vs. GRN vs. Invoice)
- **Current status:** Incomplete/unverified. The three documents exist and link to each other; whether the invoice-posting route actually *blocks* on a quantity/price mismatch, or only records a mismatch without blocking, was not confirmed by reading `PurchaseInvoiceEngine.ts` in full this phase.
- **Business purpose / why necessary:** Without enforcement, a supplier invoice could be posted (and paid) for a quantity or price that doesn't match what was actually ordered and received — the single most common purchase-fraud and billing-error vector in any purchase-to-pay system. Given this engagement already found and fixed a real unenforced-business-rule bug in a closely related area (BUG-018's back-dated salary structure), this is exactly the shape of gap worth checking specifically rather than assuming away.
- **Proposed solution:** Read `PurchaseInvoiceEngine.ts` in full against `GoodsReceiptNote`/`GRNItem` and `PurchaseOrder`/`PurchaseItem` to confirm current behavior; if unenforced, add a tolerance-banded check (e.g. flag/require approval above a configurable %/amount variance) before allowing an invoice to post.
- **DB changes:** Possibly a `matchStatus`/`varianceAmount` field on `PurchaseInvoice` if not already present.
- **API changes:** Validation added to the existing invoice-post route; no new route needed.
- **Frontend changes:** A variance warning/override screen in the purchase-invoice posting flow.
- **Dependencies:** None.
- **Complexity:** Low to confirm current behavior; low-to-medium to add enforcement if missing.
- **Testing requirements:** Attempt to post an invoice with a deliberate quantity/price mismatch against its GRN/PO and confirm the system's actual response. Can be partly verified by code trace even without execution, but a live confirmation is stronger.

---

## P1 — Mandatory

### P1-1. E-invoicing (IRN generation + QR code)
- **Current status:** Missing entirely.
- **Business purpose:** Legally mandatory for GST-registered businesses above the e-invoicing turnover threshold (currently ₹5 crore aggregate turnover per the GST Council's rules as of this engagement's knowledge — the user should confirm the current threshold, as these have been revised downward over time, directly with their GST practitioner or the GSTN portal before treating this as settled). Below threshold, this is a differentiator rather than a requirement.
- **Proposed solution:** Integrate with a GSP (GST Suvidha Provider) or the NIC e-invoice API to generate an IRN + signed QR code at the point of invoice finalization, store it against the `Sale`, and print/display the QR code on the invoice/receipt.
- **DB changes:** Add `irn`, `irnQrCode`, `irnGeneratedAt` fields to `Sale` (and `PurchaseInvoice` if generating e-invoices for purchase-side self-invoicing scenarios applies to this business — likely not).
- **API changes:** New `api/sales/[id]/e-invoice` generation route; outbound call to the chosen GSP/NIC API (requires that provider's credentials/registration — an external dependency, not purely a coding task).
- **Frontend changes:** QR code rendering on invoice/receipt templates; a status indicator if IRN generation fails and needs retry.
- **Dependencies:** Must determine whether this business is currently above the e-invoicing threshold before prioritizing this over P1 items with no such precondition.
- **Complexity:** Medium-high (the engineering itself is bounded, but external API integration, credential/registration management, and failure-mode handling — e.g. the GSTN e-invoice portal being briefly down — add real operational complexity).
- **Testing requirements:** Sandbox/test-mode IRN generation against the chosen provider before any production use; cannot be executed from this session.

### P1-2. E-way bill generation
- **Current status:** Missing entirely.
- **Business purpose:** Legally required for goods movement above a value threshold (currently ₹50,000 per consignment under most state rules, again confirm current figures) — relevant mainly for stock transfers between warehouses in different states or large customer deliveries, not for over-the-counter retail sales. Given the user's confirmed single-state business, this is lower-urgency than P1-1 and arguably closer to P2 for this specific business, though still a named gap against every India-native competitor.
- **Proposed solution:** Similar GSP/NIC API integration pattern to P1-1, triggered on `StockTransfer` or large-value `Sale`/delivery records.
- **DB/API/Frontend changes:** Analogous shape to P1-1 (new fields, new generation route, UI to display/print the e-way bill).
- **Dependencies:** Shares infrastructure with P1-1 if the same GSP integration is used for both — worth bundling as one vendor-integration project rather than two separate ones.
- **Complexity:** Medium.
- **Testing requirements:** Same as P1-1.

### P1-3. TDS/TCS deduction and reporting
- **Current status:** Incomplete — `TaxRate.taxType` has `TDS`/`TCS` enum values with no calculation or return-filing logic behind them.
- **Business purpose:** Legally required wherever applicable (e.g. TDS on certain supplier payments above threshold, TCS on certain sales). Whether this currently applies to the user's business depends on specifics (nature of supplier payments, e-commerce TCS rules) not established this phase.
- **Proposed solution:** Add deduction calculation at the relevant posting point (`SupplierPaymentEngine` for TDS, `SalesTransactionEngine` for TCS where applicable), post the deducted amount to a dedicated liability account, and build a basic quarterly return/challan summary.
- **DB changes:** New `TDSDeduction`/`TCSCollection` tracking model, or fields on existing payment/sale records.
- **API/Frontend changes:** Deduction fields in the payment/sale creation flow; a TDS/TCS summary report.
- **Dependencies:** Needs the user to confirm which transactions currently require TDS/TCS for their specific business before scoping further.
- **Complexity:** Medium.
- **Testing requirements:** Reconcile a generated TDS summary against a manually-computed one for a real period.

### P1-4. Offline-capable POS billing
- **Current status:** Missing — browser-only, no offline queue.
- **Business purpose:** The single most-cited reason small Indian retailers prefer Vyapar-style tools; a connectivity drop currently stops billing entirely.
- **Proposed solution:** Add a service-worker-backed local queue (IndexedDB) for POS sale creation that works without a network connection and syncs to the server (through the existing idempotency-key mechanism built for BUG-006, which is exactly the right primitive to prevent duplicate syncs) once connectivity returns.
- **DB changes:** None required server-side; the sync still lands through the existing `api/sales` route.
- **API changes:** None required if the idempotency key already prevents duplicates on reconnect — this is a frontend-heavy feature.
- **Frontend changes:** Significant — service worker registration, offline-state detection and UI indication, local queue management, conflict/retry handling in `POSPageClient.tsx`.
- **Dependencies:** Builds directly on the BUG-006 idempotency-key infrastructure already in place.
- **Complexity:** High (offline-first web apps are a well-known hard problem: stock-availability checks at time of sale can't be guaranteed accurate offline, which needs a deliberate UX decision about how to handle a sale of now-out-of-stock inventory made while offline).
- **Testing requirements:** Simulate a connectivity drop mid-sale and a batch of queued offline sales syncing on reconnect, confirming no duplicates and correct stock reconciliation.

### P1-5. Online payment collection (UPI/card gateway integration)
- **Current status:** Missing.
- **Business purpose:** Lets the business collect customer payments digitally (e.g. a UPI payment link on a shared invoice) rather than only recording payments made through other channels.
- **Proposed solution:** Integrate a payment gateway (e.g. Razorpay/PayU, common India-market choices) with webhook-based payment confirmation feeding into the existing `Payment`/`CustomerPayment` posting flow.
- **DB changes:** Add gateway transaction reference fields to `Payment`/`CustomerPayment`.
- **API changes:** New payment-link-creation route, new inbound webhook route for gateway confirmation callbacks.
- **Frontend changes:** "Pay Now" UI on the shared invoice page (`invoice/share/[token]/page.tsx` already exists and is a natural place to add this).
- **Dependencies:** External vendor account/credentials; genuinely a prohibited action for this session to set up or test with real funds (per this engagement's own standing rule against handling financial credentials/real transactions) — a human must create and configure the gateway account.
- **Complexity:** Medium.
- **Testing requirements:** Gateway sandbox-mode testing before going live; cannot be executed from this session.

### P1-6. Refactor the largest monolithic frontend pages
- **Current status:** `settings/page.tsx` (141 KB), `suppliers/page.tsx` (162 KB), `reports/page.tsx` (111 KB), `customers/page.tsx` (104 KB) identified as maintainability/performance risk in the architecture review.
- **Business purpose:** Not a visible feature gap to an end user today, but a compounding engineering-velocity and bug-risk cost — every future change to these pages is riskier and slower than it needs to be.
- **Proposed solution:** Break each into tab-scoped sub-components with clear prop boundaries, and introduce a shared data-fetching hook convention (so loading/error states aren't hand-rolled per page).
- **DB/API changes:** None.
- **Frontend changes:** Substantial, but behavior-preserving (a refactor, not a feature change) — lower risk than it sounds if done file-by-file with careful before/after comparison, which is exactly this engagement's established risk-mitigation discipline (checking for all consumers of a changed field before changing it).
- **Dependencies:** Best done opportunistically alongside other feature work in each page, rather than as one giant standalone refactor PR.
- **Complexity:** Medium per page, but there are four of them.
- **Testing requirements:** Full manual click-through of every tab/workflow in the refactored page before and after, since no automated UI test suite was found or could be run this phase.

### P1-7. Leave management
- **Current status:** Missing — `Attendance` tracks daily presence status only.
- **Business purpose:** Any business with employees needs leave-balance tracking and approval, which is currently entirely absent despite a fairly mature payroll module otherwise.
- **Proposed solution:** Add `LeaveType`, `LeaveBalance`, `LeaveRequest` models with an approval workflow mirroring the existing `ExpenseApproval`/`PurchaseApproval` pattern already proven in the codebase, and feed approved unpaid leave into payroll calculation.
- **DB changes:** Three new models as above.
- **API changes:** New `api/leave/*` routes.
- **Frontend changes:** New leave-request/approval UI under Employees, and a leave-balance display per employee.
- **Dependencies:** Should integrate with `PayrollEngine.ts` for unpaid-leave deduction — needs that engine's current logic reviewed first.
- **Complexity:** Medium.
- **Testing requirements:** Full leave-request-to-payroll-deduction trace for at least one test employee/period.

---

## P2 — Important

| Item | Current status | Why it matters | Rough complexity |
|---|---|---|---|
| Multi-currency accounting (FX rate capture + gain/loss posting) | Missing (fixed `"INR"` string only) | Needed only if the business starts transacting internationally | High — touches every money-posting engine |
| Supplier scorecards (on-time %, rejection rate) | Missing | Differentiator once supplier count is large | Medium — `PurchaseAnalyticsEngine.ts` is the natural home |
| Landed cost allocation (freight/duty into inventory valuation) | Missing | Matters for importers/wholesalers specifically | Medium-high |
| Statutory payroll challans (PF/ESI) + Form 16 | Incomplete (fields exist, no challan/Form 16 generation) | Required once headcount/wage crosses the legal threshold | Medium |
| Background job queue for report generation | Missing (synchronous today) | Prevents request timeouts as transactional history grows | Medium — introduces new infra (queue + worker) |
| Native mobile app | Missing (web-only) | Matches Vyapar's core strength; large undertaking | High — effectively a second frontend |
| Customer self-service portal (full login, not just a share-link) | Missing (share-link exists as a partial substitute) | Reduces "where's my invoice" support load | Medium |

---

## P3 — Advanced / Enterprise (build only on demonstrated demand)

| Item | Current status | Note |
|---|---|---|
| Multi-company consolidation | Missing | Requires rethinking the `Store`-as-singleton pattern; a genuine architectural project, not a feature bolt-on |
| CRM pipeline (leads/opportunities) | Missing | Out of scope for a billing/ERP product unless BillMaster's positioning deliberately expands |
| Manufacturing / BOM | Missing | Only relevant if the business starts assembling/kitting products |
| E-commerce channel sync | Missing | Relevant only if the business sells online in addition to in-store |
| Loyalty/rewards program | Missing | Build only if the business wants to run one — not a baseline expectation |
| Custom/no-code report builder | Missing | Large undertaking; build in response to an actual unmet reporting need, not speculatively |
| Public API / webhook platform for third-party integrations | Incomplete (one inbound webhook only) | Valuable once external integration demand exists |
| Serial-number tracking (vs. batch/lot) | Missing | Only relevant for serialized-goods retail (electronics) |
| Consignment stock tracking | Missing | Niche business model; build only if applicable |

---

## How to Use This Roadmap

Each P0/P1 item above is written to be approved or deferred independently — approving P0-3 (GST filing) does not commit to P1-1 (e-invoicing) even though they share the GST domain, and approving P1-6 (frontend refactor) does not require touching any backend logic. The recommended next step is for the user to mark which specific items (by ID) should move into implementation, in what order, so Phase 5 can begin on a scoped, approved subset rather than the full list at once.
