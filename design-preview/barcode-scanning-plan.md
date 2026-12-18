# Barcode Scanning: Audit, Design and Plan

Nothing in the app has been changed. This is waiting for your approval.
Screens: `barcode-scanning-preview.html`.

## 1. Audit

### What already works
- A "Scan barcode (F3)" box on the billing page. A USB or Bluetooth scanner that types like a keyboard can use it.
- Adding a scanned item uses the normal cart rules: quantity goes up, warehouse stock is checked.
- Search by name, SKU or barcode.
- Product form has barcode, manufacturer barcode, internal barcode and barcode type fields.
- Product creation already saves product, opening stock, batch and history together (all or nothing).
- Shortcuts F2, F3, F4, F8, F9, Esc.
- Five barcode APIs exist in `src/app/api/barcodes`. No screen calls them.

### Problems found (from reading the code, not tried with a real scanner)
| # | Problem | Effect |
|---|---|---|
| 1 | After a scan the box is cleared, then the scanner's Enter searches for an empty barcode. "E2E Return Test Product" has an empty barcode. | The wrong item can be added to the bill. Without such a product, a "not registered" popup appears. |
| 2 | The box adds an item as soon as the typed text matches any barcode. | A short code can match before the long code is finished. |
| 3 | Billing checks only one barcode field. | Manufacturer and internal barcodes are ignored. |
| 4 | The scan works only when the cursor is in the scan box. | Cashier must click or press F3. |
| 5 | Nothing stops two products having the same barcode. | Wrong item could be billed. (Today: no duplicates.) |
| 6 | `next.config.ts` has `camera=()`. | The camera is blocked for the whole app. |
| 7 | "Print Barcode Label" draws decoration bars. | The printed label cannot be scanned. |
| 8 | Opening stock history records the "new stock" as double. | The final stock is correct, only the history line is wrong. |
| 9 | No camera scanning, internet lookup or register popup. | Missing features. |

Quick check for problem 1: on the billing page press F3, then Enter, with the box empty.

### Your data today (read only)
6 products. 4 use the SKU as barcode, 1 has a 13-digit number, 1 has none. No duplicates. 1 store.
The PlayStation number `8806091234567` has a wrong check digit, so it looks like a sample.

## 2. Design

### Database: one new table (a migration is needed)
Why: a product row has fixed barcode fields, so it cannot hold any number of barcodes with pack sizes.

`product_barcodes`: id, store_id, product_id, code, barcode_type, pack_size (default 1), is_primary, created_at

- Unique on (store_id, code). Index on product_id.
- Adding a table only. No column is removed or changed. No old data is rewritten.
- Old fields (barcode, manufacturer, internal, SKU) keep working.
- I take a database backup before running the migration.

### Search order
1. `product_barcodes`
2. barcode, manufacturer barcode, internal barcode
3. SKU
4. BillMaster QR content
5. Only if truly not found: the item goes straight into the bill, and the internet is asked for its name
6. A save popup opens only if you press "Save to Products"

Matching is exact. Product name is never used for a scan.
Leading zeros are kept. UPC-A, UPC-E and the 13-digit form of the same number match each other.
A wrong check digit is rejected only when the number is also not registered.

Supported: EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, QR.

### Unknown barcode (changed on your request)
- Added to the bill at once. No popup. Scanning continues.
- You type the price. GST starts at 0% and can be changed. The bill cannot be completed without a price.
- Saving as a product is optional.
- A bill line must point to a product in the database. So an unsaved item is kept as a hidden record when the bill is completed:
  its name is on the receipt and in sales totals, but it is not on the Products page, has no stock and no cost.
- This needs a change to sale saving: skip the stock check for these items. Returns must not add stock for them.
  Product lists, stock reports and low-stock alerts must skip them. Cancelling a bill already skips them.
- No new database column is needed for this.
- Any user who can bill can add such an item and type its price. Only users with "add product" permission see Save.

### New APIs
| API | Use | Permission |
|---|---|---|
| GET `/api/pos/barcode` | Find in BillMaster | billing view |
| GET `/api/pos/barcode/external` | Internet lookup | billing view |
| POST `/api/pos/barcode/register` | Save new product + barcode together | products create |
| GET/POST/DELETE `/api/products/[id]/barcodes` | Extra barcodes | products view / edit |

### Internet lookup
- Open Food Facts (food, drinks), then Open Beauty Facts (cosmetics) and Open Products Facts (other).
- Free, no key, no account. Only the barcode number is sent, from your server, with the app name "BillMaster".
- Limit published by Open Food Facts: 100 product lookups per minute.
- Their data needs a credit line, shown in the popup.
- Runs after the item is already in the bill, so billing never waits. 4 second timeout. Results are remembered for a day.
- Expect few results for electronics, hardware and stationery.

### Scanner and camera
- Scanner: recognised by fast typing that ends with Enter. Tab can be chosen instead (saved on that computer). Ignored while you type in another field or a popup is open.
- Camera: library `barcode-detector` (new package, uses ZXing), with its decoder file stored in your app, not loaded from the internet.
- Rear camera preferred. Torch button only where the phone supports it (often not on iPhone).
- The same code is not counted again until it leaves the camera view.
- Camera turns off when closed or when you leave the page.

## 3. Files

New:
- `src/lib/barcode/normalize.ts`, `lookup.ts`, `externalLookup.ts`
- `src/app/api/pos/barcode/route.ts`, `external/route.ts`, `register/route.ts`
- `src/app/api/products/[id]/barcodes/route.ts`
- `src/components/pos/useScanner.ts`, `CameraScanner.tsx`, `RegisterProductModal.tsx` (+ CSS)
- `prisma/migrations/<date>_add_product_barcodes/migration.sql`
- decoder `.wasm` file in `public/`

Changed:
- `prisma/schema.prisma` (new model and its links)
- `src/app/pos/POSPageClient.tsx`, `pos.module.css`
- `src/lib/posDataLoader.ts` (load extra barcodes)
- `src/lib/products/ProductEngine.ts` (optional barcode, batch, expiry)
- `src/app/products/page.tsx` (barcode list in Edit)
- `src/app/api/products/route.ts`, `[id]/route.ts`, `import/route.ts` (refuse duplicate barcodes)
- `src/lib/sales/SalesTransactionEngine.ts`, `SalesReturnEngine.ts`, `src/app/api/sales/route.ts` (unsaved items)
- product lists, stock reports, dashboard counts and low-stock alerts (skip unsaved items)
- `next.config.ts` (`camera=(self)`)
- `package.json`

Not changed: the old `/api/barcodes` APIs, GST rules, payments, invoice design, purchases. Saved products are billed exactly as today.

## 4. Stages (each tested before the next)
1. Fix the scan box problems (1 to 4).
2. New table, search service, duplicate check.
3. Scanner without clicking the box.
4. Unsaved items on the bill, then the optional save popup and "link to existing product".
5. Internet lookup.
6. Camera.
7. Barcode list on the Products page.
8. Full test on the test database, then a build.

### What I cannot test
A real USB or Bluetooth scanner (I can only imitate its typing), a real phone camera, torch, and a real iPhone. You will need to try these.

## 5. Your decisions
| Question | My suggestion |
|---|---|
| How will the phone open BillMaster? The camera works only over HTTPS. | Online with HTTPS. For shop Wi-Fi only, a certificate must be set up first, and I will ask before doing that. |
| A box barcode with pack size 24: what happens? | Adds 24 pieces at the normal piece price. |
| Who can save new products? | Only users with "add product" permission. Cashiers have not got it today. |
| GST on an unsaved item? | Starts at 0%, cashier can change it. Ask your accountant if your items need tax. |

Not included: real printable barcode labels (problem 7) and the history line (problem 8). I can do these separately.

## Sources
- https://openfoodfacts.github.io/openfoodfacts-server/api
- https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side
- https://github.com/zxing-js/library
- https://npmjs.com/package/barcode-detector
- https://caniuse.com/mdn-api_barcodedetector
