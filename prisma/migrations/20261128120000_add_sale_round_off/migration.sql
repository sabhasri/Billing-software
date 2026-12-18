-- AlterTable
-- Adds the roundOff column to Sale, mirroring the one PurchaseInvoice already has. See BUG-004
-- in docs/audit/BUG_AND_ERROR_REPORT.md: the POS rounds the final total to a whole rupee but
-- never recorded the gap between that rounded total and the precise subtotal/discount/GST sum.
ALTER TABLE "sales" ADD COLUMN "round_off" DECIMAL(12,2) NOT NULL DEFAULT 0.00;
