-- Where a product's MRP and details came from. Five optional columns on products.
-- No default and no rewrite: every existing product keeps empty values, and mrp, selling_price
-- and stock are not touched.

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "data_retrieved_at" TIMESTAMP(3),
ADD COLUMN     "data_source" TEXT,
ADD COLUMN     "mrp_source" TEXT,
ADD COLUMN     "mrp_status" TEXT,
ADD COLUMN     "mrp_updated_at" TIMESTAMP(3);
