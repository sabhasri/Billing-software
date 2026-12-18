-- Extra barcodes per product. Adds one table only; no existing table or row is changed.
CREATE TABLE "product_barcodes" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "product_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "barcode_type" TEXT NOT NULL DEFAULT 'Code128',
    "pack_size" INTEGER NOT NULL DEFAULT 1,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_barcodes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "product_barcodes_store_id_code_key" ON "product_barcodes"("store_id", "code");

CREATE INDEX "product_barcodes_product_id_idx" ON "product_barcodes"("product_id");

ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "product_barcodes" ADD CONSTRAINT "product_barcodes_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE CASCADE ON UPDATE CASCADE;
