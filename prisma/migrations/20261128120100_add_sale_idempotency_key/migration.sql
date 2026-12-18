-- AlterTable
-- Adds a client-supplied idempotency key to Sale so SalesTransactionEngine's duplicate-sale
-- guard can match on an explicit per-checkout-attempt token instead of the storeId+userId+
-- paymentMode+total+items.length heuristic, which could misidentify two distinct sales
-- (different carts/customers that happen to share a total and item count) as duplicates.
-- See BUG-006 in docs/audit/BUG_AND_ERROR_REPORT.md.
ALTER TABLE "sales" ADD COLUMN "idempotency_key" TEXT;

-- CreateIndex
-- Nullable + unique: Postgres does not treat NULL as equal to NULL in a unique index, so any
-- number of sales with no idempotency key (older/other clients) can coexist; only two sales
-- for the SAME store with the SAME non-null key collide.
CREATE UNIQUE INDEX "sales_store_id_idempotency_key_key" ON "sales"("store_id", "idempotency_key");
