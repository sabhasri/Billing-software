import { prisma } from "@/lib/prisma";
import { ensureDefaultAccounts } from "@/lib/defaultCOA";

export interface VoucherLine {
  accountCode: string;
  debit: number;
  credit: number;
  description?: string;
}

export interface PostVoucherParams {
  storeId: string;
  userId: string;
  voucherNumber: string;
  voucherType: string;
  referenceType: string;
  referenceId: string;
  transactionDate?: Date;
  warehouseId?: string;
  customerId?: string;
  supplierId?: string;
  description?: string;
  lines: VoucherLine[];
  tx?: any;
}

export async function postVoucherTransaction({
  storeId,
  userId,
  voucherNumber,
  voucherType,
  referenceType,
  referenceId,
  transactionDate = new Date(),
  warehouseId,
  customerId,
  supplierId,
  description,
  lines,
  tx,
}: PostVoucherParams) {
  const db = tx || prisma;

  // 1. Idempotent & Self-Healing COA Check
  await ensureDefaultAccounts(storeId, db);

  // 2. Period Locking Check
  const lockedPeriod = await db.accountingPeriod.findFirst({
    where: {
      storeId,
      isLocked: true,
      startDate: { lte: transactionDate },
      endDate: { gte: transactionDate },
    },
  });

  if (lockedPeriod) {
    throw new Error(
      `Accounting Period "${lockedPeriod.periodName}" is locked. Cannot post voucher #${voucherNumber} for date ${transactionDate.toISOString().split("T")[0]}.`
    );
  }

  // 3. Log all generated journal entries before saving for debugging
  console.log(`[GL POSTING VOUCHER #${voucherNumber}] Type: ${voucherType}, Ref: ${referenceId}`);
  console.log(
    `[JOURNAL LINES BREAKDOWN]:`,
    lines.map((l) => ({ code: l.accountCode, debit: l.debit, credit: l.credit, desc: l.description }))
  );

  let finalLines = [...lines];
  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of finalLines) {
    if (line.debit < 0 || line.credit < 0) {
      throw new Error(`Invalid line entry for voucher #${voucherNumber}. Debit and Credit cannot be negative.`);
    }
    totalDebit += Number(line.debit);
    totalCredit += Number(line.credit);
  }

  let debitRounded = Number(totalDebit.toFixed(2));
  let creditRounded = Number(totalCredit.toFixed(2));
  const diff = Number((debitRounded - creditRounded).toFixed(2));

  // Auto Round-Off Adjustment for small balance (e.g. <= 0.50)
  if (Math.abs(diff) > 0 && Math.abs(diff) <= 0.50) {
    if (diff > 0) {
      finalLines.push({
        accountCode: "5900",
        debit: 0,
        credit: Math.abs(diff),
        description: `Round Off Adjustment for voucher #${voucherNumber}`,
      });
    } else {
      finalLines.push({
        accountCode: "5900",
        debit: Math.abs(diff),
        credit: 0,
        description: `Round Off Adjustment for voucher #${voucherNumber}`,
      });
    }

    totalDebit = finalLines.reduce((acc, l) => acc + Number(l.debit), 0);
    totalCredit = finalLines.reduce((acc, l) => acc + Number(l.credit), 0);
    debitRounded = Number(totalDebit.toFixed(2));
    creditRounded = Number(totalCredit.toFixed(2));
  }

  if (debitRounded !== creditRounded) {
    const linesDetail = finalLines
      .map(
        (l, idx) =>
          `  Line ${idx + 1}: Account=${l.accountCode}, Debit=${Number(l.debit).toFixed(2)}, Credit=${Number(l.credit).toFixed(2)} (${l.description || "No desc"})`
      )
      .join("\n");

    throw new Error(
      `Double-Entry Unbalanced Error for voucher #${voucherNumber}: Total Debit (${debitRounded.toFixed(2)}) does not equal Total Credit (${creditRounded.toFixed(2)}).\nJournal Entry Breakdown:\n${linesDetail}`
    );
  }

  // 4. Duplicate Voucher Posting Check
  const existingVoucher = await db.ledgerEntry.findFirst({
    where: { storeId, voucherNumber, referenceId, status: "Posted" },
  });

  if (existingVoucher) {
    console.warn(`Voucher #${voucherNumber} for ref #${referenceId} is already posted. Skipping duplicate.`);
    return [];
  }

  // 5. Pre-validate that all referenced accounts exist before writing any records
  const missingAccounts: Array<{ accountCode: string; accountName: string }> = [];
  const accountMap: Record<string, any> = {};

  for (const line of finalLines) {
    if (!accountMap[line.accountCode]) {
      const acc = await db.account.findUnique({
        where: { storeId_accountCode: { storeId, accountCode: line.accountCode } },
      });
      if (!acc) {
        missingAccounts.push({
          accountCode: line.accountCode,
          accountName: line.description || `Account ${line.accountCode}`,
        });
      } else {
        accountMap[line.accountCode] = acc;
      }
    }
  }

  if (missingAccounts.length > 0) {
    const err: any = new Error("Chart of Accounts validation failed");
    err.error = "Chart of Accounts validation failed";
    err.missingAccounts = missingAccounts;
    err.suggestion = "Run ensureDefaultAccounts() or Accounting Repair.";
    throw err;
  }

  const createdEntries: any[] = [];

  // 6. Post each line atomically and update Account currentBalance
  for (const line of finalLines) {
    const account = accountMap[line.accountCode];
    const dVal = Number(line.debit);
    const cVal = Number(line.credit);

    let balanceDelta = 0;
    if (account.accountType === "Assets" || account.accountType === "Expenses") {
      balanceDelta = dVal - cVal;
    } else {
      balanceDelta = cVal - dVal;
    }

    // Use the Prisma `update` return value — the authoritative post-increment row — as the
    // source for this line's recorded `balance`, rather than the pre-loop `accountMap` snapshot.
    // See BUG-014 in docs/audit/BUG_AND_ERROR_REPORT.md: a voucher whose `lines` reference the
    // same account twice used to have its second `LedgerEntry.balance` omit the first line's own
    // effect, because both lines read `account.currentBalance` from the same cached pre-loop
    // object. Writing the updated row back into `accountMap` also keeps every later line for
    // this account code (further down in this same voucher, or in this same loop) consistent,
    // so the real `Account.currentBalance` and the audit-trail `LedgerEntry.balance` values
    // never diverge, even under a single multi-line-same-account voucher.
    const updatedAccount = await db.account.update({
      where: { id: account.id },
      data: { currentBalance: { increment: balanceDelta } },
    });
    accountMap[line.accountCode] = updatedAccount;

    const entry = await db.ledgerEntry.create({
      data: {
        storeId,
        voucherNumber,
        voucherType,
        referenceType,
        referenceId,
        transactionDate,
        postingDate: new Date(),
        accountId: account.id,
        accountCode: account.accountCode,
        accountName: account.accountName,
        debit: dVal,
        credit: cVal,
        balance: Number(updatedAccount.currentBalance),
        currency: account.currency || "INR",
        description: line.description || description || `${voucherType} #${voucherNumber}`,
        warehouseId: warehouseId || null,
        customerId: customerId || null,
        supplierId: supplierId || null,
        userId,
        status: "Posted",
      },
    });

    createdEntries.push(entry);
  }

  console.log(`[GL POSTING SUCCESSFUL] Voucher #${voucherNumber} posted with ${createdEntries.length} entries.`);
  return createdEntries;
}
