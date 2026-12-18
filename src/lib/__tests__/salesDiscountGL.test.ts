import { VoucherLine } from "@/lib/glPostingEngine";

/**
 * Unit Test Suite for Sales Double-Entry Accounting Balances
 * 
 * Verifies that for all sales scenarios:
 * 1. No discount
  * 2. Percentage discount
 * 3. Fixed amount discount
 * 4. Tax-inclusive pricing
 * 5. Tax-exclusive pricing
 * 
 * Total Debit ALWAYS equals Total Credit.
 */

export interface SalesCalculationParams {
  subtotal: number;
  discountType: "none" | "percent" | "fixed";
  discountValue: number; // percentage (e.g. 10) or fixed amount (e.g. 50)
  taxRate: number; // percentage (e.g. 18)
  isTaxInclusive: boolean;
  paymentMode: "Cash" | "Bank" | "Credit";
}

export function generateSalesGLVoucher(params: SalesCalculationParams) {
  let grossSubtotal = params.subtotal;
  let discountAmount = 0;

  if (params.discountType === "percent") {
    discountAmount = Number(((grossSubtotal * params.discountValue) / 100).toFixed(2));
  } else if (params.discountType === "fixed") {
    discountAmount = Math.min(grossSubtotal, params.discountValue);
  }

  let taxableAmount = grossSubtotal - discountAmount;
  let cgst = 0;
  let sgst = 0;

  if (params.taxRate > 0) {
    if (params.isTaxInclusive) {
      // Extract tax from inclusive amount
      const totalTax = Number((taxableAmount - taxableAmount / (1 + params.taxRate / 100)).toFixed(2));
      taxableAmount = taxableAmount - totalTax;
      cgst = Number((totalTax / 2).toFixed(2));
      sgst = Number((totalTax / 2).toFixed(2));
    } else {
      // Calculate tax on top of exclusive amount
      const totalTax = Number(((taxableAmount * params.taxRate) / 100).toFixed(2));
      cgst = Number((totalTax / 2).toFixed(2));
      sgst = Number((totalTax / 2).toFixed(2));
    }
  }

  const gstTotal = Number((cgst + sgst).toFixed(2));
  const netTotal = Number((taxableAmount + gstTotal).toFixed(2));

  const debitAccount = params.paymentMode === "Credit" ? "1100" : params.paymentMode === "Bank" ? "1010" : "1000";

  const lines: VoucherLine[] = [
    {
      accountCode: debitAccount,
      debit: netTotal,
      credit: 0,
      description: `Debit ${debitAccount} for sale`,
    },
  ];

  if (discountAmount > 0) {
    lines.push({
      accountCode: "4300",
      debit: discountAmount,
      credit: 0,
      description: `Debit 4300 Sales Discount Allowed`,
    });
  }

  lines.push({
    accountCode: "4000",
    debit: 0,
    credit: grossSubtotal,
    description: `Credit 4000 Sales Revenue`,
  });

  if (gstTotal > 0) {
    lines.push({
      accountCode: "2100",
      debit: 0,
      credit: gstTotal,
      description: `Credit 2100 GST Payable`,
    });
  }

  const totalDebit = Number(lines.reduce((sum, l) => sum + l.debit, 0).toFixed(2));
  const totalCredit = Number(lines.reduce((sum, l) => sum + l.credit, 0).toFixed(2));
  const isBalanced = totalDebit === totalCredit;

  return {
    subtotal: grossSubtotal,
    discountAmount,
    taxableAmount,
    cgst,
    sgst,
    gstTotal,
    netTotal,
    totalDebit,
    totalCredit,
    isBalanced,
    lines,
  };
}

export function runSalesAccountingUnitTests() {
  console.log("=== RUNNING SALES DOUBLE-ENTRY ACCOUNTING UNIT TESTS ===");

  const testCases: Array<{ name: string; params: SalesCalculationParams }> = [
    {
      name: "1. No Discount (Standard Sale)",
      params: { subtotal: 1000, discountType: "none", discountValue: 0, taxRate: 18, isTaxInclusive: false, paymentMode: "Cash" },
    },
    {
      name: "2. Percentage Discount (10% Off)",
      params: { subtotal: 1000, discountType: "percent", discountValue: 10, taxRate: 18, isTaxInclusive: false, paymentMode: "Cash" },
    },
    {
      name: "3. Fixed Amount Discount (₹150 Off)",
      params: { subtotal: 1000, discountType: "fixed", discountValue: 150, taxRate: 18, isTaxInclusive: false, paymentMode: "Bank" },
    },
    {
      name: "4. Tax-Inclusive Pricing (18% Tax Included)",
      params: { subtotal: 1180, discountType: "none", discountValue: 0, taxRate: 18, isTaxInclusive: true, paymentMode: "Cash" },
    },
    {
      name: "5. Tax-Exclusive Pricing with 15% Discount",
      params: { subtotal: 2000, discountType: "percent", discountValue: 15, taxRate: 18, isTaxInclusive: false, paymentMode: "Credit" },
    },
  ];

  let passedCount = 0;
  for (const tc of testCases) {
    const res = generateSalesGLVoucher(tc.params);
    if (!res.isBalanced) {
      console.error(`❌ TEST FAILED: ${tc.name}`);
      console.error(`   Total Debit (${res.totalDebit}) !== Total Credit (${res.totalCredit})`);
      console.error(`   Voucher Lines:`, res.lines);
      throw new Error(`Unit Test Failed for ${tc.name}`);
    }
    console.log(`✅ TEST PASSED: ${tc.name} | Debit = ${res.totalDebit}, Credit = ${res.totalCredit}`);
    passedCount++;
  }

  console.log(`=== ALL ${passedCount}/${testCases.length} SALES ACCOUNTING UNIT TESTS PASSED ===`);
  return true;
}
