import { prisma } from "@/lib/prisma";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";

export const DEFAULT_ACCOUNTS = [
  // Assets
  { accountCode: ACCOUNT_CODES.CASH, accountName: "Cash on Hand", accountType: "Assets", accountGroup: "Cash", openingBalance: 0, description: "Main cash box and store registers" },
  { accountCode: ACCOUNT_CODES.BANK, accountName: "Bank Account", accountType: "Assets", accountGroup: "Bank", openingBalance: 0, description: "Primary operating bank account" },
  { accountCode: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE, accountName: "Accounts Receivable", accountType: "Assets", accountGroup: "Accounts Receivable", openingBalance: 0, description: "Outstanding customer debt" },
  { accountCode: ACCOUNT_CODES.SUPPLIER_ADVANCES, accountName: "Supplier Advances", accountType: "Assets", accountGroup: "Prepayments", openingBalance: 0, description: "Prepayments to suppliers not yet matched to a specific bill/invoice — the unallocated portion of a Supplier Payment whose totalAmount exceeds the sum of its allocations (see BUG-011 fix in docs/audit/BUG_AND_ERROR_REPORT.md)." },
  { accountCode: ACCOUNT_CODES.INVENTORY_ASSET, accountName: "Inventory Asset", accountType: "Assets", accountGroup: "Inventory", openingBalance: 0, description: "Total store merchandise inventory value" },
  { accountCode: ACCOUNT_CODES.INPUT_GST, accountName: "Input GST Credit", accountType: "Assets", accountGroup: "Taxes Receivable", openingBalance: 0, description: "Input GST credit on purchases" },
  { accountCode: "1300", accountName: "Fixed Assets", accountType: "Assets", accountGroup: "Fixed Assets", openingBalance: 0, description: "Equipment, machinery, and furniture" },

  // Liabilities
  { accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE, accountName: "Accounts Payable", accountType: "Liabilities", accountGroup: "Accounts Payable", openingBalance: 0, description: "Outstanding supplier debt" },
  { accountCode: ACCOUNT_CODES.GRN_CLEARING, accountName: "GR/IR Clearing (Goods Received, Not Yet Invoiced)", accountType: "Liabilities", accountGroup: "GR/IR Clearing", openingBalance: 0, description: "Suspense account for goods received via GRN that have not yet been matched to a Purchase Invoice. Cleared when the matching invoice is posted (see BUG-007 fix in docs/audit/BUG_AND_ERROR_REPORT.md)." },
  { accountCode: ACCOUNT_CODES.GST_PAYABLE, accountName: "GST / Sales Tax Payable", accountType: "Liabilities", accountGroup: "Taxes Payable", openingBalance: 0, description: "Tax collected payable to government" },
  { accountCode: ACCOUNT_CODES.TAX_PAYABLE, accountName: "Other Tax Payable", accountType: "Liabilities", accountGroup: "Taxes Payable", openingBalance: 0, description: "Withholding tax and other statutory taxes payable" },
  { accountCode: ACCOUNT_CODES.SALARIES_PAYABLE, accountName: "Salaries Payable", accountType: "Liabilities", accountGroup: "Payroll Liabilities", openingBalance: 0, description: "Net employee salary payable until disbursed" },
  { accountCode: ACCOUNT_CODES.PF_PAYABLE, accountName: "Provident Fund Payable", accountType: "Liabilities", accountGroup: "Payroll Liabilities", openingBalance: 0, description: "Employee and employer PF contributions payable to EPFO" },
  { accountCode: ACCOUNT_CODES.ESI_PAYABLE, accountName: "ESI Payable", accountType: "Liabilities", accountGroup: "Payroll Liabilities", openingBalance: 0, description: "Employee State Insurance contributions payable" },
  { accountCode: ACCOUNT_CODES.PROFESSIONAL_TAX_PAYABLE, accountName: "Professional Tax Payable", accountType: "Liabilities", accountGroup: "Payroll Liabilities", openingBalance: 0, description: "Professional tax withheld from employees, payable to state government" },
  { accountCode: ACCOUNT_CODES.TDS_PAYABLE, accountName: "TDS Payable (Salaries)", accountType: "Liabilities", accountGroup: "Payroll Liabilities", openingBalance: 0, description: "Tax deducted at source on salaries, payable to Income Tax Department" },
  { accountCode: "2200", accountName: "Loans Payable", accountType: "Liabilities", accountGroup: "Loans", openingBalance: 0, description: "Short-term and long-term bank loans" },

  // Equity
  { accountCode: ACCOUNT_CODES.OWNER_EQUITY, accountName: "Owner / Shareholder Equity", accountType: "Equity", accountGroup: "Equity", openingBalance: 0, description: "Owner capital investment" },
  { accountCode: ACCOUNT_CODES.RETAINED_EARNINGS, accountName: "Retained Earnings", accountType: "Equity", accountGroup: "Equity", openingBalance: 0, description: "Accumulated net earnings" },

  // Revenue
  { accountCode: ACCOUNT_CODES.SALES_REVENUE, accountName: "Sales Revenue", accountType: "Revenue", accountGroup: "Sales", openingBalance: 0, description: "Income from POS and commercial sales" },
  { accountCode: ACCOUNT_CODES.SERVICE_INCOME, accountName: "Service Income", accountType: "Revenue", accountGroup: "Service Income", openingBalance: 0, description: "Income from services rendered" },
  { accountCode: ACCOUNT_CODES.OTHER_INCOME, accountName: "Other Income", accountType: "Revenue", accountGroup: "Other Income", openingBalance: 0, description: "Discounts received, interest, and misc income" },
  { accountCode: ACCOUNT_CODES.SALES_DISCOUNT_ALLOWED, accountName: "Sales Discount Allowed", accountType: "Revenue", accountGroup: "Sales", openingBalance: 0, description: "Discounts and promotional allowances granted to customers" },

  // Expenses
  { accountCode: ACCOUNT_CODES.PURCHASE_EXPENSE_COGS, accountName: "Purchase Expense (COGS)", accountType: "Expenses", accountGroup: "Purchase", openingBalance: 0, description: "Cost of goods purchased for resale" },
  { accountCode: ACCOUNT_CODES.SALARY_EXPENSE, accountName: "Salary & Wages Expense", accountType: "Expenses", accountGroup: "Salary", openingBalance: 0, description: "Staff payroll and wages" },
  { accountCode: ACCOUNT_CODES.EMPLOYER_PF_EXPENSE, accountName: "Employer PF Contribution Expense", accountType: "Expenses", accountGroup: "Salary", openingBalance: 0, description: "Employer-side statutory PF contribution cost" },
  { accountCode: ACCOUNT_CODES.RENT_EXPENSE, accountName: "Rent Expense", accountType: "Expenses", accountGroup: "Rent", openingBalance: 0, description: "Store and warehouse property rent" },
  { accountCode: ACCOUNT_CODES.UTILITIES_EXPENSE, accountName: "Utilities Expense", accountType: "Expenses", accountGroup: "Utilities", openingBalance: 0, description: "Electricity, water, and internet bills" },
  { accountCode: ACCOUNT_CODES.MARKETING_EXPENSE, accountName: "Marketing & Ads Expense", accountType: "Expenses", accountGroup: "Marketing", openingBalance: 0, description: "Promotional campaigns and advertising" },
  { accountCode: ACCOUNT_CODES.TRAVEL_EXPENSE, accountName: "Travel & Transport Expense", accountType: "Expenses", accountGroup: "Travel", openingBalance: 0, description: "Freight, fuel, and business travel" },
  { accountCode: ACCOUNT_CODES.DEPRECIATION_EXPENSE, accountName: "Depreciation Expense", accountType: "Expenses", accountGroup: "Depreciation", openingBalance: 0, description: "Asset depreciation and amortization" },
  { accountCode: ACCOUNT_CODES.CASH_OVER_SHORT, accountName: "Cash Over/Short", accountType: "Expenses", accountGroup: "Cash Management", openingBalance: 0, description: "Net variance between a cash drawer's expected and physically counted balance at closing — a debit records a shortage, a credit records an overage (see BUG-013 fix in docs/audit/BUG_AND_ERROR_REPORT.md)." },
  { accountCode: ACCOUNT_CODES.ROUND_OFF, accountName: "Round Off", accountType: "Expenses", accountGroup: "Miscellaneous", openingBalance: 0, description: "Net gap between a POS sale's precise subtotal/discount/GST sum and the whole-rupee total actually charged — a debit records a round-down (customer paid less), a credit records a round-up (customer paid more) (see BUG-004 fix in docs/audit/BUG_AND_ERROR_REPORT.md)." },
  { accountCode: ACCOUNT_CODES.MISC_EXPENSE, accountName: "Miscellaneous Expense", accountType: "Expenses", accountGroup: "Miscellaneous", openingBalance: 0, description: "General administrative expenses" },
];

/**
 * Idempotent & Self-Healing Chart of Accounts Initialization.
 * Checks every required default account individually. If missing, auto-creates it cleanly
 * while preserving existing user accounts and balances.
 */
export async function ensureDefaultAccounts(storeId: string, tx?: any): Promise<string[]> {
  const db = tx ?? prisma;
  const repairedAccounts: string[] = [];

  for (const acc of DEFAULT_ACCOUNTS) {
    const existing = await db.account.findUnique({
      where: { storeId_accountCode: { storeId, accountCode: acc.accountCode } },
    });

    if (!existing) {
      await db.account.create({
        data: {
          storeId,
          accountCode: acc.accountCode,
          accountName: acc.accountName,
          accountType: acc.accountType,
          accountGroup: acc.accountGroup,
          openingBalance: acc.openingBalance,
          currentBalance: acc.openingBalance,
          description: acc.description,
          isActive: true,
          allowManualEntries: true,
        },
      });
      repairedAccounts.push(`${acc.accountCode} (${acc.accountName})`);
    }
  }

  if (repairedAccounts.length > 0) {
    console.log(`[SELF-HEALING ACCOUNTING] Auto-repaired missing default accounts for Store "${storeId}":`, repairedAccounts.join(", "));
  }

  return repairedAccounts;
}
