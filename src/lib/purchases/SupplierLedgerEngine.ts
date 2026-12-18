import { prisma } from "@/lib/prisma";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";

export interface RecordLedgerEntryInput {
  storeId: string;
  supplierId: string;
  transactionType:
    | "Opening Balance"
    | "Purchase Invoice"
    | "Debit Note"
    | "Credit Note"
    | "Payment"
    | "Purchase Return"
    | "Manual Adjustment";
  referenceNumber: string;
  debit: number;
  credit: number;
  purchaseInvoiceId?: string;
  description?: string;
  userId?: string;
  remarks?: string;
  transactionDate?: Date;
  tx?: any;
}

export class SupplierLedgerEngine {
  /**
   * Record Immutable Supplier Ledger Entry
   */
  static async recordLedgerEntry(input: RecordLedgerEntryInput) {
    const db = input.tx || prisma;
    const {
      storeId,
      supplierId,
      transactionType,
      referenceNumber,
      debit,
      credit,
      purchaseInvoiceId,
      description,
      userId,
      remarks,
      transactionDate = new Date(),
    } = input;

    if (debit < 0 || credit < 0) {
      throw new Error("Debit and credit amounts must be non-negative.");
    }

    const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new Error("Supplier not found.");

    // Fetch latest running balance for this supplier
    const lastEntry = await db.supplierLedger.findFirst({
      where: { supplierId },
      orderBy: { createdAt: "desc" },
    });

    const previousBalance = lastEntry ? Number(lastEntry.runningBalance) : Number(supplier.outstandingPayable || 0);

    // Supplier Payable: Credit increases liability (+), Debit reduces liability (-)
    const newRunningBalance = previousBalance + credit - debit;

    const effectiveStoreId = storeId || supplier.storeId;

    const entry = await db.supplierLedger.create({
      data: {
        storeId: effectiveStoreId,
        supplierId,
        purchaseInvoiceId: purchaseInvoiceId || null,
        referenceNumber,
        referenceNo: referenceNumber,
        referenceType: transactionType,
        transactionType,
        transactionDate,
        date: transactionDate,
        description: description || `${transactionType} Ref: ${referenceNumber}`,
        debit,
        credit,
        balance: newRunningBalance,
        runningBalance: newRunningBalance,
        userId: userId || null,
        remarks: remarks || null,
      },
    });

    // Sync Supplier Outstanding Balance
    await db.supplier.update({
      where: { id: supplierId },
      data: {
        outstandingPayable: newRunningBalance,
      },
    });

    return entry;
  }

  /**
   * Reconcile & Backfill Missing Supplier Ledger Entries Chronologically
   */
  static async reconcileSupplierLedger(supplierId: string, storeId?: string) {
    return await prisma.$transaction(async (tx) => {
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) return null;

      const effectiveStoreId = storeId || supplier.storeId;

      // 1. Fetch all Posted Purchase Invoices for supplier
      const purchaseInvoices = await tx.purchaseInvoice.findMany({
        where: { supplierId, status: { not: "Cancelled" } },
        include: { purchaseOrder: true, goodsReceipt: true },
      });

      // 2. Fetch all Supplier Payments (from SupplierPayment table)
      const supplierPayments = await tx.supplierPayment.findMany({
        where: { supplierId, status: { not: "Cancelled" } },
      });

      // 3. Fetch all generic Outward Payments (from Payment table)
      const genericPayments = await tx.payment.findMany({
        where: { supplierId, direction: "Outward" },
      });

      // 4. Fetch Purchase Returns for supplier
      const purchaseReturns = await tx.purchaseReturn.findMany({
        where: { supplierId, status: { not: "Cancelled" } },
      });

      // 5. Fetch existing SupplierLedger entries
      const existingLedger = await tx.supplierLedger.findMany({
        where: { supplierId },
      });

      // Build map of existing reference numbers / IDs to avoid duplicates
      const existingRefs = new Set<string>();
      existingLedger.forEach((l: any) => {
        if (l.referenceNumber) existingRefs.add(l.referenceNumber);
        if (l.referenceNo) existingRefs.add(l.referenceNo);
        if (l.purchaseInvoiceId) existingRefs.add(`PI:${l.purchaseInvoiceId}`);
      });

      // Assemble all raw transactions missing from ledger
      const rawEvents: Array<{
        date: Date;
        referenceNumber: string;
        referenceType: string;
        description: string;
        debit: number;
        credit: number;
        purchaseInvoiceId?: string;
        uniqueKey: string;
      }> = [];

      // Add Purchase Invoices (Credit = grandTotal, increases liability)
      purchaseInvoices.forEach((inv: any) => {
        const key = `PI:${inv.id}`;
        if (!existingRefs.has(inv.invoiceNumber) && !existingRefs.has(key)) {
          const poRef = inv.purchaseOrder?.poNumber ? ` (PO: ${inv.purchaseOrder.poNumber})` : "";
          const grnRef = inv.goodsReceipt?.grnNumber ? ` (GRN: ${inv.goodsReceipt.grnNumber})` : "";
          rawEvents.push({
            date: new Date(inv.invoiceDate || inv.createdAt),
            referenceNumber: inv.invoiceNumber,
            referenceType: "Purchase Invoice",
            description: `Purchase Invoice ${inv.invoiceNumber}${inv.supplierInvoiceNumber ? ` (Supplier Ref: ${inv.supplierInvoiceNumber})` : ""}${poRef}${grnRef}`,
            debit: 0,
            credit: Number(inv.grandTotal),
            purchaseInvoiceId: inv.id,
            uniqueKey: key,
          });
        }
      });

      // Add Supplier Payments (Debit = totalAmount, reduces liability)
      supplierPayments.forEach((sp: any) => {
        const key = `SP:${sp.id}`;
        const refNo = sp.paymentNumber || sp.referenceNumber || `PAY-${sp.id.slice(-6)}`;
        if (!existingRefs.has(refNo) && !existingRefs.has(key)) {
          rawEvents.push({
            date: new Date(sp.paymentDate || sp.createdAt),
            referenceNumber: refNo,
            referenceType: "Payment",
            description: `Supplier Payment ${refNo} via ${sp.paymentMethod || "Bank Transfer"}`,
            debit: Number(sp.totalAmount || sp.amount),
            credit: 0,
            uniqueKey: key,
          });
        }
      });

      // Add Generic Outward Payments if not already covered
      genericPayments.forEach((gp: any) => {
        const refNo = gp.referenceNo || `PAY-${gp.id.slice(-6)}`;
        const key = `GP:${gp.id}`;
        if (!existingRefs.has(refNo) && !existingRefs.has(key)) {
          rawEvents.push({
            date: new Date(gp.createdAt),
            referenceNumber: refNo,
            referenceType: "Payment",
            description: gp.notes || `Outward Payment Ref: ${refNo}`,
            debit: Number(gp.amount),
            credit: 0,
            uniqueKey: key,
          });
        }
      });

      // Add Purchase Returns (Debit = total, reduces liability)
      purchaseReturns.forEach((pr: any) => {
        const refNo = pr.returnNumber || `PRET-${pr.id.slice(-6)}`;
        const key = `PR:${pr.id}`;
        if (!existingRefs.has(refNo) && !existingRefs.has(key)) {
          rawEvents.push({
            date: new Date(pr.returnDate || pr.createdAt),
            referenceNumber: refNo,
            referenceType: "Purchase Return",
            description: `Purchase Return ${refNo}${pr.reason ? ` - ${pr.reason}` : ""}`,
            debit: Number(pr.totalAmount || pr.total || 0),
            credit: 0,
            uniqueKey: key,
          });
        }
      });

      // Insert any missing rawEvents into DB
      for (const ev of rawEvents) {
        await tx.supplierLedger.create({
          data: {
            storeId: effectiveStoreId,
            supplierId,
            purchaseInvoiceId: ev.purchaseInvoiceId || null,
            referenceNumber: ev.referenceNumber,
            referenceNo: ev.referenceNumber,
            referenceType: ev.referenceType,
            transactionType: ev.referenceType,
            transactionDate: ev.date,
            date: ev.date,
            description: ev.description,
            debit: ev.debit,
            credit: ev.credit,
            balance: 0,
            runningBalance: 0,
          },
        });
      }

      // Re-fetch all ledger entries sorted chronologically by date & createdAt
      const allEntries = await tx.supplierLedger.findMany({
        where: { supplierId },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      });

      // Re-calculate chronological running balances
      let currentRunningBalance = 0;
      for (const entry of allEntries) {
        const credit = Number(entry.credit);
        const debit = Number(entry.debit);
        currentRunningBalance = currentRunningBalance + credit - debit;

        await tx.supplierLedger.update({
          where: { id: entry.id },
          data: {
            balance: currentRunningBalance,
            runningBalance: currentRunningBalance,
          },
        });
      }

      // Sync final running balance with supplier.outstandingPayable
      const finalOutstanding = Math.max(0, currentRunningBalance);
      await tx.supplier.update({
        where: { id: supplierId },
        data: { outstandingPayable: finalOutstanding },
      });

      return {
        totalEntries: allEntries.length,
        backfilledCount: rawEvents.length,
        finalOutstanding,
      };
    });
  }

  /**
   * Calculate Accounts Payable Ageing Analysis
   */
  static async calculateAgeing(storeId: string, supplierId?: string) {
    const where: any = { storeId };
    if (supplierId && supplierId !== "All") where.supplierId = supplierId;

    const payables = await prisma.supplierPayable.findMany({
      where: {
        ...where,
        amountOutstanding: { gt: 0 },
        status: { notIn: ["Paid", "Cancelled"] },
      },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        purchaseInvoice: { select: { invoiceNumber: true, supplierInvoiceNumber: true } },
      },
      orderBy: { dueDate: "asc" },
    });

    const now = new Date();
    const buckets = {
      current: 0,
      days1To30: 0,
      days31To60: 0,
      days61To90: 0,
      above90Days: 0,
    };

    let totalOutstanding = 0;
    let totalOverdue = 0;
    let dueThisWeek = 0;
    let dueThisMonth = 0;

    const sevenDaysLater = new Date(now.getTime() + 7 * 86400000);
    const thirtyDaysLater = new Date(now.getTime() + 30 * 86400000);

    const processedPayables = payables.map((p) => {
      const outstanding = Number(p.amountOutstanding);
      totalOutstanding += outstanding;

      const due = new Date(p.dueDate);
      const diffMs = now.getTime() - due.getTime();
      const ageingDays = Math.max(0, Math.ceil(diffMs / 86400000));

      if (due < now) totalOverdue += outstanding;
      if (due >= now && due <= sevenDaysLater) dueThisWeek += outstanding;
      if (due >= now && due <= thirtyDaysLater) dueThisMonth += outstanding;

      let bucketName = "Current";
      if (ageingDays > 0 && ageingDays <= 30) {
        buckets.days1To30 += outstanding;
        bucketName = "1-30 Days";
      } else if (ageingDays > 30 && ageingDays <= 60) {
        buckets.days31To60 += outstanding;
        bucketName = "31-60 Days";
      } else if (ageingDays > 60 && ageingDays <= 90) {
        buckets.days61To90 += outstanding;
        bucketName = "61-90 Days";
      } else if (ageingDays > 90) {
        buckets.above90Days += outstanding;
        bucketName = "90+ Days";
      } else {
        buckets.current += outstanding;
      }

      return {
        id: p.id,
        supplierId: p.supplierId,
        supplierName: p.supplier.name,
        billNumber: p.billNumber,
        invoiceNumber: p.purchaseInvoice?.invoiceNumber || p.billNumber,
        billDate: p.billDate,
        dueDate: p.dueDate,
        billAmount: Number(p.billAmount),
        amountPaid: Number(p.amountPaid),
        amountOutstanding: outstanding,
        ageingDays,
        bucket: bucketName,
        status: p.status,
      };
    });

    return {
      summary: {
        totalOutstanding: Number(totalOutstanding.toFixed(2)),
        totalOverdue: Number(totalOverdue.toFixed(2)),
        dueThisWeek: Number(dueThisWeek.toFixed(2)),
        dueThisMonth: Number(dueThisMonth.toFixed(2)),
        buckets: {
          current: Number(buckets.current.toFixed(2)),
          days1To30: Number(buckets.days1To30.toFixed(2)),
          days31To60: Number(buckets.days31To60.toFixed(2)),
          days61To90: Number(buckets.days61To90.toFixed(2)),
          above90Days: Number(buckets.above90Days.toFixed(2)),
        },
      },
      payables: processedPayables,
    };
  }

  /**
   * Generate Full Supplier Account Statement
   */
  static async getSupplierStatement(supplierId: string, startDate?: string, endDate?: string) {
    const supplier = await prisma.supplier.findUnique({
      where: { id: supplierId },
      include: { store: true },
    });
    if (!supplier) throw new Error("Supplier not found.");

    const start = startDate ? new Date(startDate) : new Date(0);
    const end = endDate ? new Date(endDate) : new Date();

    // Compute Opening Balance before startDate
    const priorEntries = await prisma.supplierLedger.findMany({
      where: {
        supplierId,
        transactionDate: { lt: start },
      },
    });
    const openingBalance = priorEntries.reduce((sum, e) => sum + Number(e.credit) - Number(e.debit), 0);

    // Fetch Transactions within range
    const periodEntries = await prisma.supplierLedger.findMany({
      where: {
        supplierId,
        transactionDate: { gte: start, lte: end },
      },
      orderBy: { transactionDate: "asc" },
      include: {
        purchaseInvoice: { select: { invoiceNumber: true, supplierInvoiceNumber: true } },
      },
    });

    let running = openingBalance;
    const items = periodEntries.map((e) => {
      const db = Number(e.debit);
      const cr = Number(e.credit);
      running = running + cr - db;

      return {
        id: e.id,
        date: e.transactionDate,
        transactionType: e.transactionType,
        referenceNumber: e.referenceNumber,
        invoiceNumber: e.purchaseInvoice?.invoiceNumber || e.referenceNumber,
        description: e.description,
        debit: db,
        credit: cr,
        runningBalance: Number(running.toFixed(2)),
      };
    });

    const totalDebits = items.reduce((s, i) => s + i.debit, 0);
    const totalCredits = items.reduce((s, i) => s + i.credit, 0);
    const closingBalance = openingBalance + totalCredits - totalDebits;

    return {
      supplier: {
        id: supplier.id,
        name: supplier.name,
        code: (supplier as any).code || supplier.id,
        phone: supplier.phone,
        email: supplier.email,
        gstin: supplier.gstNumber,
        outstandingPayable: Number(supplier.outstandingPayable || 0),
      },
      period: {
        startDate: start.toISOString().split("T")[0],
        endDate: end.toISOString().split("T")[0],
      },
      openingBalance: Number(openingBalance.toFixed(2)),
      closingBalance: Number(closingBalance.toFixed(2)),
      totalDebits: Number(totalDebits.toFixed(2)),
      totalCredits: Number(totalCredits.toFixed(2)),
      statement: items,
    };
  }

  /**
   * Writeoff Accounts Payable Record
   */
  static async writeoffPayable(payableId: string, userId: string, reason: string) {
    return prisma.$transaction(async (tx) => {
      const payable = await tx.supplierPayable.findUnique({
        where: { id: payableId },
        include: { supplier: true },
      });

      if (!payable) throw new Error("Accounts Payable record not found.");
      if (payable.status === "Cancelled" || payable.status === "Paid") {
        throw new Error("Cannot write off paid or cancelled payable record.");
      }

      const writeoffAmount = Number(payable.amountOutstanding);
      if (writeoffAmount <= 0) throw new Error("No outstanding balance to write off.");

      // Mark Payable as Cancelled / Written Off
      await tx.supplierPayable.update({
        where: { id: payableId },
        data: {
          status: "Cancelled",
          amountOutstanding: 0,
          notes: payable.notes ? `${payable.notes}\n[Written Off]: ${reason}` : `[Written Off]: ${reason}`,
        },
      });

      // Record Supplier Ledger Debit Entry (Reduces Payable)
      await this.recordLedgerEntry({
        storeId: payable.storeId,
        supplierId: payable.supplierId,
        transactionType: "Manual Adjustment",
        referenceNumber: `WO-${payable.billNumber}`,
        debit: writeoffAmount,
        credit: 0,
        description: `Payable Write-off: ${reason}`,
        userId,
        tx,
      });

      // GL Voucher Posting
      // Debit Accounts Payable (2000)
      // Credit Sales Revenue / Other Income (4000)
      await postVoucherTransaction({
        storeId: payable.storeId,
        userId,
        voucherNumber: `WO-${payable.billNumber}`,
        voucherType: "Payable Write-off",
        referenceType: "SupplierPayable",
        referenceId: payable.id,
        transactionDate: new Date(),
        supplierId: payable.supplierId,
        description: `Accounts Payable Write-off for Bill #${payable.billNumber} - Reason: ${reason}`,
        lines: [
          {
            accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
            debit: writeoffAmount,
            credit: 0,
            description: `Write-off Accounts Payable Liability - ${payable.supplier.name}`,
          },
          {
            accountCode: ACCOUNT_CODES.SALES_REVENUE,
            debit: 0,
            credit: writeoffAmount,
            description: `Payable Write-off Income/Gain`,
          },
        ],
        tx,
      });

      // Audit Log
      await createAuditLog({
        userId,
        module: "Accounts Payable",
        action: "Write-off",
        description: `Wrote off Accounts Payable Bill #${payable.billNumber} (₹${writeoffAmount.toFixed(2)}). Reason: ${reason}`,
        referenceId: payable.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId: payable.storeId,
        userId,
        title: "Accounts Payable Written Off",
        message: `Written off bill #${payable.billNumber} (₹${writeoffAmount.toFixed(2)}) for ${payable.supplier.name}`,
        type: "warning",
        module: "Purchases",
        referenceId: payable.id,
      });

      return payable;
    });
  }
}
