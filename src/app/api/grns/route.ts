// This endpoint (`/api/grns`) was a duplicate implementation of GRN
// list/create — a second, independently-written copy of the same logic
// that already lives in `/api/grn` (used by the actual GRN UI at
// /purchases/grn). Having two separate implementations risked them
// drifting apart over time (different validation, different inventory
// sync behavior) even though nothing in the app currently calls this
// plural route.
//
// Re-exporting from the canonical `/api/grn` route keeps this URL alive
// (in case anything external still points to it) while guaranteeing it
// can never behave differently from the real GRN endpoint again. This
// mirrors the same pattern already used by `/api/purchase-requisitions`,
// which re-exports from `/api/purchase-requests`.
export { GET, POST } from "@/app/api/grn/route";
