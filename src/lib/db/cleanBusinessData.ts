import { prisma } from "@/lib/prisma";

/**
 * Enterprise Business Data Wipe Utility.
 * 
 * PRESERVED SYSTEM MODELS:
 * - store, warehouse, role, permission, user, passwordHistory, session, loginActivity, passwordResetToken
 * - setting, account, accountingPeriod, bankAccount, cashAccount, expenseCategory, incomeCategory, taxRate
 * 
 * WIPED BUSINESS MODELS (ordered from child/dependent entities to parent entities):
 */
const BUSINESS_MODELS_ORDERED = [
  // 1. Payment allocations, notes & ledgers
  "customerPaymentAllocation",
  "supplierPaymentAllocation",
  "customerLedger",
  "supplierLedger",
  "creditOverrideLog",
  "supplierNote",

  // 2. Payments, Receivables & Payables
  "customerPayment",
  "supplierPayment",
  "customerReceivable",
  "supplierPayable",
  "payment",

  // 3. Sales & Sales Returns
  "saleItem",
  "saleReturnItem",
  "saleReturn",
  "sale",

  // 4. Purchases, Invoices, GRN & Purchase Returns
  "purchaseReturnItem",
  "purchaseReturn",
  "supplierInvoiceItem",
  "supplierInvoice",
  "gRNItem",
  "goodsReceiptNote",
  "pOApprovalHistory",
  "purchaseItem",
  "purchaseOrder",
  "pRApprovalHistory",
  "purchaseRequestItem",
  "purchaseRequest",

  // 5. Stock Transfers, Adjustments, Batches & Inventory
  "stockTransferItem",
  "stockTransfer",
  "inventoryAdjustment",
  "inventoryTransaction",
  "inventoryBatch",
  "productBatch",
  "inventory",

  // 6. Financial & Operational Transactions
  "journalEntryLine",
  "journalEntry",
  "ledgerEntry",
  "cashTransaction",
  "bankTransfer",
  "bankReconciliation",
  "cashClosing",
  "expenseAttachment",
  "expenseApproval",
  "expense",
  "recurringExpense",
  "income",
  "taxTransaction",

  // 7. Master Business Entities & System Logs
  "product",
  "category",
  "customer",
  "supplier",
  "scheduledReport",
  "auditLog"
];

export async function cleanBusinessData() {
  console.log("[DATA CLEANUP] Starting complete business data reset...");

  return await prisma.$transaction(async (tx) => {
    for (const modelKey of BUSINESS_MODELS_ORDERED) {
      const delegate = (tx as any)[modelKey];
      if (delegate && typeof delegate.deleteMany === "function") {
        try {
          await delegate.deleteMany();
          console.log(`[DATA CLEANUP] Wiped ${modelKey}`);
        } catch (err: any) {
          console.warn(`[DATA CLEANUP] Warning deleting ${modelKey}:`, err.message);
        }
      }
    }

    console.log("[DATA CLEANUP] Business data successfully reset!");
    return { success: true, message: "Business data cleaned successfully." };
  });
}
