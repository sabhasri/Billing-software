import { prisma } from "@/lib/prisma";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

export interface PaymentAllocationInput {
  payableId?: string;
  purchaseInvoiceId?: string;
  allocatedAmount: number;
  remarks?: string;
}

export interface CreateSupplierPaymentInput {
  storeId: string;
  supplierId: string;
  paymentDate?: Date;
  paymentMethod?: string;
  paymentReference?: string;
  bankAccountId?: string;
  cashAccountId?: string;
  currency?: string;
  exchangeRate?: number;
  totalAmount: number;
  remarks?: string;
  attachmentUrl?: string;
  paidBy: string;
  status?: "Draft" | "Pending Approval" | "Approved" | "Posted";
  allocations?: PaymentAllocationInput[];
}

export class SupplierPaymentEngine {
  /**
   * Auto-generate sequential payment number: SPAY-000001
   */
  static async generatePaymentNumber(storeId: string, tx?: any): Promise<string> {
    const db = tx || prisma;
    const lastPayment = await db.supplierPayment.findFirst({
      where: { storeId },
      orderBy: { createdAt: "desc" },
      select: { paymentNumber: true },
    });

    if (!lastPayment || !lastPayment.paymentNumber) {
      return "SPAY-000001";
    }

    const match = lastPayment.paymentNumber.match(/SPAY-(\d+)/);
    if (!match) return "SPAY-000001";

    const nextSeq = parseInt(match[1], 10) + 1;
    return `SPAY-${nextSeq.toString().padStart(6, "0")}`;
  }

  /**
   * Create Supplier Payment Record
   */
  static async createPayment(input: CreateSupplierPaymentInput) {
    const {
      storeId,
      supplierId,
      paymentDate = new Date(),
      paymentMethod = "Bank Transfer",
      paymentReference,
      bankAccountId,
      cashAccountId,
      currency = "INR",
      exchangeRate = 1.0,
      totalAmount,
      remarks,
      attachmentUrl,
      paidBy,
      status = "Posted",
      allocations = [],
    } = input;

    if (totalAmount <= 0) {
      throw new Error("Total payment amount must be greater than zero.");
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new Error("Supplier not found.");

    const totalAllocated = allocations.reduce((sum, a) => sum + a.allocatedAmount, 0);
    if (totalAllocated > totalAmount + 0.01) {
      throw new Error(`Total allocated amount (₹${totalAllocated}) cannot exceed total payment (₹${totalAmount}).`);
    }

    return prisma.$transaction(async (tx) => {
      const paymentNumber = await this.generatePaymentNumber(storeId, tx);
      const unallocated = Number((totalAmount - totalAllocated).toFixed(2));

      // Create Payment Header
      const payment = await tx.supplierPayment.create({
        data: {
          storeId,
          supplierId,
          paymentNumber,
          paymentDate,
          paymentMethod,
          paymentReference: paymentReference || null,
          referenceNumber: paymentReference || null,
          amount: totalAmount,
          totalAmount,
          allocatedAmount: totalAllocated,
          unallocatedAmount: unallocated,
          currency,
          exchangeRate,
          bankAccountId: bankAccountId || null,
          cashAccountId: cashAccountId || null,
          remarks: remarks || null,
          attachmentUrl: attachmentUrl || null,
          paymentStatus: status,
          status,
          paidBy,
        },
      });

      // Process Allocations
      if (allocations.length > 0) {
        for (const alloc of allocations) {
          if (alloc.allocatedAmount <= 0) continue;

          let payableId = alloc.payableId;
          let purchaseInvoiceId = alloc.purchaseInvoiceId;
          let invNumber = "";
          let invAmount = 0;
          let remainingBal = 0;

          if (payableId) {
            const payable = await tx.supplierPayable.findUnique({ where: { id: payableId } });
            if (payable) {
              invNumber = payable.billNumber;
              invAmount = Number(payable.billAmount);
              remainingBal = Math.max(0, Number(payable.amountOutstanding) - alloc.allocatedAmount);
              if (!purchaseInvoiceId && payable.purchaseInvoiceId) {
                purchaseInvoiceId = payable.purchaseInvoiceId;
              }
            }
          } else if (purchaseInvoiceId) {
            const inv = await tx.purchaseInvoice.findUnique({ where: { id: purchaseInvoiceId } });
            if (inv) {
              invNumber = inv.invoiceNumber;
              invAmount = Number(inv.grandTotal);
              remainingBal = Math.max(0, Number(inv.outstandingAmount) - alloc.allocatedAmount);
            }
          }

          await tx.supplierPaymentAllocation.create({
            data: {
              supplierPaymentId: payment.id,
              payableId: payableId || null,
              purchaseInvoiceId: purchaseInvoiceId || null,
              invoiceNumber: invNumber,
              invoiceAmount: invAmount,
              allocatedAmount: alloc.allocatedAmount,
              remainingBalance: remainingBal,
              allocationDate: paymentDate,
              remarks: alloc.remarks || null,
            },
          });
        }
      }

      // If status is Posted, execute financial postings
      if (status === "Posted") {
        await this.executePostings(payment.id, paidBy, tx);
      }

      // Audit Log
      await createAuditLog({
        userId: paidBy,
        module: "Supplier Payments",
        action: "Create",
        description: `Created Supplier Payment ${paymentNumber} for ${supplier.name} (₹${totalAmount.toFixed(2)})`,
        referenceId: payment.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId,
        userId: paidBy,
        title: "Supplier Payment Created",
        message: `Supplier payment ${paymentNumber} (₹${totalAmount.toFixed(2)}) created for ${supplier.name}.`,
        type: "info",
        module: "Purchases",
        referenceId: payment.id,
      });

      return payment;
    });
  }

  /**
   * Execute Financial Postings for a Payment (In Transaction)
   */
  private static async executePostings(paymentId: string, userId: string, tx: any) {
    const payment = await tx.supplierPayment.findUnique({
      where: { id: paymentId },
      include: {
        supplier: true,
        allocations: {
          include: { payable: true, purchaseInvoice: true },
        },
      },
    });

    if (!payment) throw new Error("Payment record not found.");

    const totalAmountNum = Number(payment.totalAmount);
    const allocatedNum = Number(payment.allocatedAmount);

    // 1. Update Accounts Payable & Purchase Invoice balances for allocations
    for (const alloc of payment.allocations) {
      const allocAmt = Number(alloc.allocatedAmount);

      if (alloc.payableId) {
        const payable = await tx.supplierPayable.findUnique({ where: { id: alloc.payableId } });
        if (payable) {
          const newPaid = Number(payable.amountPaid) + allocAmt;
          const newOutstanding = Math.max(0, Number(payable.billAmount) - newPaid);
          const newStatus = newOutstanding <= 0.01 ? "Paid" : "Partially Paid";

          await tx.supplierPayable.update({
            where: { id: alloc.payableId },
            data: {
              amountPaid: newPaid,
              amountOutstanding: newOutstanding,
              status: newStatus,
              lastPaymentDate: payment.paymentDate,
            },
          });
        }
      }

      if (alloc.purchaseInvoiceId) {
        const inv = await tx.purchaseInvoice.findUnique({ where: { id: alloc.purchaseInvoiceId } });
        if (inv) {
          const newPaid = Number(inv.amountPaid) + allocAmt;
          const newOutstanding = Math.max(0, Number(inv.grandTotal) - newPaid);
          const newStatus = newOutstanding <= 0.01 ? "Paid" : "Partially Paid";

          await tx.purchaseInvoice.update({
            where: { id: alloc.purchaseInvoiceId },
            data: {
              amountPaid: newPaid,
              outstandingAmount: newOutstanding,
              paymentStatus: newStatus,
            },
          });
        }
      }
    }

    // 2. Record Supplier Ledger Entry (Debit reduces liability)
    const transactionType = "Payment";
    await SupplierLedgerEngine.recordLedgerEntry({
      storeId: payment.storeId,
      supplierId: payment.supplierId,
      transactionType,
      referenceNumber: payment.paymentNumber,
      debit: totalAmountNum,
      credit: 0,
      description: `${transactionType} via ${payment.paymentMethod} (Ref: ${payment.paymentReference || payment.paymentNumber})`,
      userId,
      transactionDate: payment.paymentDate,
      tx,
    });

    // 3. Post General Ledger Voucher
    // Debit Accounts Payable (2000) for the portion actually allocated to a specific bill/invoice,
    // and Supplier Advances (1150) for any unallocated remainder, rather than debiting the whole
    // Accounts Payable liability for money that hasn't been matched to any recognized liability
    // yet (see BUG-011 in docs/audit/BUG_AND_ERROR_REPORT.md — a payment used to be allowed to
    // exceed its allocations with the FULL amount still posted against Accounts Payable, so the
    // GL/Trial Balance overstated how much liability the payment actually cleared).
    // Credit Cash (1000) or Bank Account (1010) for the full amount either way — that side is
    // unaffected by how the debit is split.
    const creditAccount = payment.paymentMethod === "Cash" ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK;
    const unallocatedNum = Number(Math.max(0, totalAmountNum - allocatedNum).toFixed(2));
    const debitLines: any[] = [];
    if (allocatedNum > 0) {
      debitLines.push({
        accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
        debit: allocatedNum,
        credit: 0,
        description: `Debit Accounts Payable Liability (allocated portion) - ${payment.supplier.name}`,
      });
    }
    if (unallocatedNum > 0) {
      debitLines.push({
        accountCode: ACCOUNT_CODES.SUPPLIER_ADVANCES,
        debit: unallocatedNum,
        credit: 0,
        description: `Debit Supplier Advances (unallocated portion, not yet matched to a bill) - ${payment.supplier.name}`,
      });
    }
    // If somehow neither line applies (totalAmountNum is 0 — already blocked earlier by the
    // "must be greater than zero" check in createPayment, so this is just a defensive fallback),
    // keep the old single-line behavior rather than posting an unbalanced voucher.
    if (debitLines.length === 0) {
      debitLines.push({
        accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
        debit: totalAmountNum,
        credit: 0,
        description: `Debit Accounts Payable Liability - ${payment.supplier.name}`,
      });
    }

    await postVoucherTransaction({
      storeId: payment.storeId,
      userId,
      voucherNumber: payment.paymentNumber,
      voucherType: "Supplier Payment",
      referenceType: "SupplierPayment",
      referenceId: payment.id,
      transactionDate: payment.paymentDate,
      supplierId: payment.supplierId,
      description: `Supplier Payment ${payment.paymentNumber} to ${payment.supplier.name} via ${payment.paymentMethod}`,
      lines: [
        ...debitLines,
        {
          accountCode: creditAccount,
          debit: 0,
          credit: totalAmountNum,
          description: `Credit ${payment.paymentMethod} for Supplier Payment ${payment.paymentNumber}`,
        },
      ],
      tx,
    });

    // 4. Update Bank Account Balance if applicable
    if (payment.bankAccountId) {
      await tx.bankAccount.update({
        where: { id: payment.bankAccountId },
        data: {
          currentBalance: { decrement: totalAmountNum },
        },
      });
    }

    // Mark status as Posted
    await tx.supplierPayment.update({
      where: { id: paymentId },
      data: { paymentStatus: "Posted", status: "Posted" },
    });
  }

  /**
   * Approve a Supplier Payment
   */
  static async approvePayment(paymentId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.supplierPayment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new Error("Payment record not found.");
      if (payment.paymentStatus === "Posted" || payment.paymentStatus === "Cancelled") {
        throw new Error(`Cannot approve payment in '${payment.paymentStatus}' status.`);
      }

      const updated = await tx.supplierPayment.update({
        where: { id: paymentId },
        data: {
          paymentStatus: "Approved",
          status: "Approved",
          approvedBy: userId,
        },
      });

      await createAuditLog({
        userId,
        module: "Supplier Payments",
        action: "Approve",
        description: `Approved Supplier Payment ${payment.paymentNumber}`,
        referenceId: payment.id,
        tx,
      });

      return updated;
    });
  }

  /**
   * Post an Approved / Draft Payment
   */
  static async postPayment(paymentId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.supplierPayment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new Error("Payment record not found.");
      if (payment.paymentStatus === "Posted" || payment.paymentStatus === "Cancelled") {
        throw new Error(`Payment is already ${payment.paymentStatus}.`);
      }

      await this.executePostings(paymentId, userId, tx);

      const postedPayment = await tx.supplierPayment.findUnique({ where: { id: paymentId } });
      return postedPayment;
    });
  }

  /**
   * Cancel a Supplier Payment & Reverse Postings
   */
  static async cancelPayment(paymentId: string, userId: string, reason: string) {
    return prisma.$transaction(async (tx) => {
      const payment = await tx.supplierPayment.findUnique({
        where: { id: paymentId },
        include: {
          supplier: true,
          allocations: true,
        },
      });

      if (!payment) throw new Error("Payment record not found.");
      if (payment.paymentStatus === "Cancelled") throw new Error("Payment is already cancelled.");

      const isWasPosted = payment.paymentStatus === "Posted";
      const totalAmountNum = Number(payment.totalAmount);

      // 1. Mark status as Cancelled
      await tx.supplierPayment.update({
        where: { id: paymentId },
        data: {
          paymentStatus: "Cancelled",
          status: "Cancelled",
          remarks: payment.remarks ? `${payment.remarks}\n[Cancelled]: ${reason}` : `[Cancelled]: ${reason}`,
        },
      });

      if (isWasPosted) {
        // 2. Reverse allocations on Payables & Purchase Invoices
        for (const alloc of payment.allocations) {
          const allocAmt = Number(alloc.allocatedAmount);

          if (alloc.payableId) {
            const payable = await tx.supplierPayable.findUnique({ where: { id: alloc.payableId } });
            if (payable) {
              const newPaid = Math.max(0, Number(payable.amountPaid) - allocAmt);
              const newOutstanding = Number(payable.billAmount) - newPaid;
              const newStatus = newPaid <= 0 ? "Open" : "Partially Paid";

              await tx.supplierPayable.update({
                where: { id: alloc.payableId },
                data: {
                  amountPaid: newPaid,
                  amountOutstanding: newOutstanding,
                  status: newStatus,
                },
              });
            }
          }

          if (alloc.purchaseInvoiceId) {
            const inv = await tx.purchaseInvoice.findUnique({ where: { id: alloc.purchaseInvoiceId } });
            if (inv) {
              const newPaid = Math.max(0, Number(inv.amountPaid) - allocAmt);
              const newOutstanding = Number(inv.grandTotal) - newPaid;
              const newStatus = newPaid <= 0 ? "Unpaid" : "Partially Paid";

              await tx.purchaseInvoice.update({
                where: { id: alloc.purchaseInvoiceId },
                data: {
                  amountPaid: newPaid,
                  outstandingAmount: newOutstanding,
                  paymentStatus: newStatus,
                },
              });
            }
          }
        }

        // 3. Record Supplier Ledger Credit Entry (Restores Supplier Payable liability)
        await SupplierLedgerEngine.recordLedgerEntry({
          storeId: payment.storeId,
          supplierId: payment.supplierId,
          transactionType: "Manual Adjustment",
          referenceNumber: `REV-${payment.paymentNumber}`,
          debit: 0,
          credit: totalAmountNum,
          description: `Payment Cancellation Reversal: ${reason}`,
          userId,
          tx,
        });

        // 4. GL Reversal Voucher
        // Debit Cash (1000) / Bank (1010) for the full amount.
        // Credit Accounts Payable (2000) / Supplier Advances (1150) in the same split the
        // original posting used, so cancelling a payment doesn't leave a stray balance in
        // either account (mirrors the BUG-011 split above).
        const debitAccount = payment.paymentMethod === "Cash" ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK;
        const unallocatedNumRev = Number(Math.max(0, totalAmountNum - Number(payment.allocatedAmount)).toFixed(2));
        const allocatedNumRev = Number((totalAmountNum - unallocatedNumRev).toFixed(2));
        const creditLines: any[] = [];
        if (allocatedNumRev > 0) {
          creditLines.push({
            accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
            debit: 0,
            credit: allocatedNumRev,
            description: `Restore Accounts Payable Liability (allocated portion) - ${payment.supplier.name}`,
          });
        }
        if (unallocatedNumRev > 0) {
          creditLines.push({
            accountCode: ACCOUNT_CODES.SUPPLIER_ADVANCES,
            debit: 0,
            credit: unallocatedNumRev,
            description: `Reverse Supplier Advances (unallocated portion) - ${payment.supplier.name}`,
          });
        }
        if (creditLines.length === 0) {
          creditLines.push({
            accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
            debit: 0,
            credit: totalAmountNum,
            description: `Restore Accounts Payable Liability - ${payment.supplier.name}`,
          });
        }

        await postVoucherTransaction({
          storeId: payment.storeId,
          userId,
          voucherNumber: `REV-${payment.paymentNumber}`,
          voucherType: "Payment Cancellation",
          referenceType: "SupplierPayment",
          referenceId: payment.id,
          transactionDate: new Date(),
          supplierId: payment.supplierId,
          description: `Reversal of Supplier Payment ${payment.paymentNumber} - Reason: ${reason}`,
          lines: [
            {
              accountCode: debitAccount,
              debit: totalAmountNum,
              credit: 0,
              description: `Reverse ${payment.paymentMethod} Payment`,
            },
            ...creditLines,
          ],
          tx,
        });

        // 5. Restore Bank Account balance if applicable
        if (payment.bankAccountId) {
          await tx.bankAccount.update({
            where: { id: payment.bankAccountId },
            data: {
              currentBalance: { increment: totalAmountNum },
            },
          });
        }
      }

      // Audit Log
      await createAuditLog({
        userId,
        module: "Supplier Payments",
        action: "Cancel",
        description: `Cancelled Supplier Payment ${payment.paymentNumber} (₹${totalAmountNum.toFixed(2)}). Reason: ${reason}`,
        referenceId: payment.id,
        tx,
      });

      return payment;
    });
  }
}
