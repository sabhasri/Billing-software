/**
 * Canonical set of terminal/cancelled Sale status values, shared by every place that needs to
 * know "is this sale dead" instead of each maintaining its own ad-hoc list of status strings.
 *
 * This closes BUG-003 from docs/audit/BUG_AND_ERROR_REPORT.md: SalesReturnEngine used to check
 * only the literal string "Cancelled", so a sale voided via PUT /api/sales/[id] using "Void" or
 * "Voided" was not recognized as dead and could still be returned against. It also backs
 * BUG-002's fix: PUT /api/sales/[id] now uses this same list to decide when a status change
 * needs a full stock/GL/ledger reversal (SalesTransactionEngine.reverseSale), not just a bare
 * status write.
 */
export const SALE_TERMINAL_STATUSES = new Set([
  "Void",
  "Voided",
  "Cancelled",
  "Refunded",
  "Returned",
]);

export function isSaleTerminalStatus(status: string | null | undefined): boolean {
  return !!status && SALE_TERMINAL_STATUSES.has(status);
}
