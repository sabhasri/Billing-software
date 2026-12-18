import { prisma } from "@/lib/prisma";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";
import { InventoryEngine } from "@/lib/inventory/InventoryEngine";

export interface PurchaseReturnItemInput {
  productId: string;
  batchId?: string;
  quantityReturned: number;
  unitPrice: number;
  discountPercent?: number;
  taxPercent?: number;
  returnReason?: string;
  condition?: "Good" | "Damaged" | "Expired" | "Wrong Item" | "Defective";
}

export interface CreatePurchaseReturnInput {
  storeId: string;
  supplierId: string;
  warehouseId: string;
  purchaseOrderId?: string;
  goodsReceiptId?: string;
  purchaseInvoiceId?: string;
  returnDate?: Date;
  returnReason?: string;
  remarks?: string;
  status?: "Draft" | "Pending Approval" | "Approved" | "Posted";
  createdBy: string;
  items: PurchaseReturnItemInput[];
}

export class PurchaseReturnEngine {
  /**
   * Auto-generate sequential return number: PRET-000001
   */
  static async generateReturnNumber(storeId: string, tx?: any): Promise<string> {
    const db = tx || prisma;
    const lastReturn = await db.purchaseReturn.findFirst({
      where: { storeId },
      orderBy: { createdAt: "desc" },
      select: { returnNumber: true },
    });

    if (!lastReturn || !lastReturn.returnNumber) {
      return "PRET-000001";
    }

    const match = lastReturn.returnNumber.match(/PRET-(\d+)/);
    if (!match) return "PRET-000001";

    const nextSeq = parseInt(match[1], 10) + 1;
    return `PRET-${nextSeq.toString().padStart(6, "0")}`;
  }

  /**
   * Create Purchase Return Record
   */
  static async createReturn(input: CreatePurchaseReturnInput) {
    const {
      storeId,
      supplierId,
      warehouseId,
      purchaseOrderId,
      goodsReceiptId,
      purchaseInvoiceId,
      returnDate = new Date(),
      returnReason = "Damaged Goods",
      remarks,
      status = "Posted",
      createdBy,
      items,
    } = input;

    if (!items || items.length === 0) {
      throw new Error("Purchase return must contain at least one line item.");
    }

    const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new Error("Supplier not found.");

    const warehouse = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
    if (!warehouse) throw new Error("Warehouse not found.");

    // Idempotency: Check for recent duplicate return creation within 10 seconds
    if (purchaseInvoiceId) {
      const recentDuplicate = await prisma.purchaseReturn.findFirst({
        where: {
          purchaseInvoiceId,
          supplierId,
          createdById: createdBy,
          createdAt: { gte: new Date(Date.now() - 10000) },
        },
        include: { items: true },
      });
      if (recentDuplicate) {
        console.warn(`[PURCHASE RETURN] Returning existing recent duplicate return #${recentDuplicate.returnNumber}`);
        return recentDuplicate;
      }
    }

    let purchaseInvoiceObj: any = null;
    let previousReturnItems: any[] = [];
    if (purchaseInvoiceId) {
      purchaseInvoiceObj = await prisma.purchaseInvoice.findUnique({
        where: { id: purchaseInvoiceId },
        include: { items: { include: { product: true } } },
      });

      if (!purchaseInvoiceObj) throw new Error("Purchase Invoice not found.");
      if (purchaseInvoiceObj.supplierId !== supplierId) {
        throw new Error("The selected purchase invoice does not belong to this supplier.");
      }

      previousReturnItems = await prisma.purchaseReturnItem.findMany({
        where: {
          purchaseReturn: {
            purchaseInvoiceId,
            status: { not: "Cancelled" },
          },
        },
      });
    }

    // Item line calculation
    let subtotal = 0;
    let totalDiscount = 0;
    let totalTaxable = 0;
    let totalTax = 0;

    const processedItems: any[] = [];

    for (const item of items) {
      const qty = item.quantityReturned;
      if (qty <= 0) throw new Error("Item return quantity must be greater than zero.");

      let unitPrice = item.unitPrice;
      let taxPct = item.taxPercent || 0;

      if (purchaseInvoiceObj) {
        const invItem = purchaseInvoiceObj.items.find((ii: any) => ii.productId === item.productId);
        if (!invItem) {
          throw new Error(`Selected product does not belong to Purchase Invoice ${purchaseInvoiceObj.invoiceNumber}.`);
        }

        const alreadyReturned = previousReturnItems
          .filter((ri) => ri.productId === item.productId)
          .reduce((sum, ri) => sum + Number(ri.quantityReturned), 0);

        const remainingReturnable = Number(invItem.quantity) - alreadyReturned;
        if (qty > remainingReturnable) {
          throw new Error(`Return quantity (${qty}) for product '${invItem.product.name}' exceeds the remaining returnable quantity (${remainingReturnable}).`);
        }

        unitPrice = Number(invItem.purchasePrice);
        taxPct = Number(invItem.taxPercent || 0);
      }

      // Resolve the batch this return line is actually against, preferring (in order): an
      // explicitly supplied batchId; the batch linked via the originating GRN/Invoice line, when
      // this return is tied to a Purchase Invoice; and only then falling back to "the most
      // recently created Active batch" as a last-resort guess. See BUG-010 in
      // docs/audit/BUG_AND_ERROR_REPORT.md — previously that guess was the ONLY behavior, with
      // no attempt to derive the real originating batch even when one was traceable.
      let resolvedBatchId = item.batchId || null;

      if (!resolvedBatchId && purchaseInvoiceObj) {
        const invItem = purchaseInvoiceObj.items.find((ii: any) => ii.productId === item.productId);
        if (invItem?.goodsReceiptItemId) {
          const grnItem = await prisma.gRNItem.findUnique({ where: { id: invItem.goodsReceiptItemId } });
          // grnItem.batchId is a ProductBatch id (not an InventoryBatch id — see the same
          // ProductBatch/InventoryBatch distinction noted in InventoryEngine.reverseSaleItems),
          // so the warehouse-scoped InventoryBatch is resolved via the shared batchNumber.
          if (grnItem?.batchId) {
            const productBatch = await prisma.productBatch.findUnique({ where: { id: grnItem.batchId } });
            if (productBatch) {
              const matchedInvBatch = await prisma.inventoryBatch.findFirst({
                where: { productId: item.productId, warehouseId, batchNumber: productBatch.batchNumber },
              });
              if (matchedInvBatch) resolvedBatchId = matchedInvBatch.id;
            }
          }
        }
      }

      if (!resolvedBatchId) {
        const activeBatch = await prisma.inventoryBatch.findFirst({
          where: { productId: item.productId, warehouseId, status: "Active" },
          orderBy: { createdAt: "desc" },
        });
        if (activeBatch) {
          resolvedBatchId = activeBatch.id;
        }
      }

      const discPct = item.discountPercent || 0;
      const gross = qty * unitPrice;
      const discAmt = (gross * discPct) / 100;
      const taxable = gross - discAmt;
      const taxAmt = (taxable * taxPct) / 100;
      const lineTotal = taxable + taxAmt;

      subtotal += gross;
      totalDiscount += discAmt;
      totalTaxable += taxable;
      totalTax += taxAmt;

      processedItems.push({
        productId: item.productId,
        batchId: resolvedBatchId,
        quantity: Math.round(qty),
        quantityReturned: qty,
        unitPrice,
        purchasePrice: unitPrice,
        discountPercent: discPct,
        taxPercent: taxPct,
        gstRate: taxPct,
        taxableValue: Number(taxable.toFixed(2)),
        taxAmount: Number(taxAmt.toFixed(2)),
        total: Number(lineTotal.toFixed(2)),
        lineTotal: Number(lineTotal.toFixed(2)),
        returnReason: item.returnReason || returnReason,
        condition: item.condition || "Damaged",
      });
    }

    const cgst = totalTax / 2;
    const sgst = totalTax / 2;
    const grandTotal = Number((totalTaxable + totalTax).toFixed(2));

    return prisma.$transaction(async (tx) => {
      const returnNumber = await this.generateReturnNumber(storeId, tx);

      const purchaseReturn = await tx.purchaseReturn.create({
        data: {
          storeId,
          supplierId,
          warehouseId,
          purchaseOrderId: purchaseOrderId || null,
          goodsReceiptId: goodsReceiptId || null,
          purchaseInvoiceId: purchaseInvoiceId || null,
          returnNumber,
          returnDate,
          returnReason,
          reason: returnReason,
          remarks: remarks || null,
          subtotal: Number(subtotal.toFixed(2)),
          discountAmount: Number(totalDiscount.toFixed(2)),
          taxableAmount: Number(totalTaxable.toFixed(2)),
          cgst: Number(cgst.toFixed(2)),
          sgst: Number(sgst.toFixed(2)),
          igst: 0,
          cess: 0,
          total: grandTotal,
          grandTotal,
          status: "Draft",
          approvalStatus: "Approved",
          createdById: createdBy,
          createdBy,
          items: {
            create: processedItems,
          },
        },
        include: { items: true },
      });

      // If status is Posted, execute financial & inventory return postings
      if (status === "Posted") {
        await this.executePostings(purchaseReturn.id, createdBy, tx);
      }

      // Audit Log
      await createAuditLog({
        userId: createdBy,
        module: "Purchase Returns",
        action: "Create",
        description: `Created Purchase Return ${returnNumber} for ${supplier.name} (₹${grandTotal.toFixed(2)})`,
        referenceId: purchaseReturn.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId,
        userId: createdBy,
        title: "Purchase Return Created",
        message: `Purchase return ${returnNumber} (₹${grandTotal.toFixed(2)}) created for ${supplier.name}.`,
        type: "info",
        module: "Purchases",
        referenceId: purchaseReturn.id,
      });

      return tx.purchaseReturn.findUnique({
        where: { id: purchaseReturn.id },
        include: { items: true, supplier: true, warehouse: true },
      });
    });
  }

  /**
   * Execute Financial & Inventory Postings for Purchase Return (In Transaction)
   */
  private static async executePostings(returnId: string, userId: string, tx: any) {
    const returnRecord = await tx.purchaseReturn.findUnique({
      where: { id: returnId },
      include: {
        supplier: true,
        items: { include: { product: true } },
      },
    });

    if (!returnRecord) throw new Error("Purchase Return record not found.");

    const grandTotalNum = Number(returnRecord.grandTotal);
    const taxableNum = Number(returnRecord.taxableAmount);
    const taxNum = Number(returnRecord.cgst) + Number(returnRecord.sgst) + Number(returnRecord.igst);

    // 1. Inventory Stock Reduction & Stock Movements
    // Routed through InventoryEngine.processReturnByBatch (updates the EXACT InventoryBatch
    // this return line resolved to, via recordStockMovement + syncInventory) instead of hand-
    // editing Inventory.currentStock / InventoryBatch directly and writing a raw
    // InventoryTransaction row. See BUG-009 in docs/audit/BUG_AND_ERROR_REPORT.md: the old
    // direct-write here never called syncInventory(), so Inventory.currentStock could silently
    // drift from SUM(InventoryBatch.quantityAvailable). The batch each line targets is now
    // resolved in createReturn with a preference order that favors the real originating
    // GRN/Invoice batch over a "most recent Active batch" guess — see BUG-010. A line with no
    // resolvable batch at all has nothing to debit and is skipped here (forcibly decrementing
    // Inventory.currentStock with no batch behind it would itself violate the
    // Inventory.currentStock == SUM(InventoryBatch.quantityAvailable) invariant on the next
    // sync, which is the exact problem BUG-009 is about).
    const returnBatchedItems = returnRecord.items
      .filter((item: any) => item.batchId)
      .map((item: any) => ({
        productId: item.productId,
        batchId: item.batchId,
        quantity: Math.round(Number(item.quantityReturned)),
      }));

    if (returnBatchedItems.length > 0) {
      await InventoryEngine.processReturnByBatch({
        userId,
        items: returnBatchedItems,
        referenceId: returnRecord.id,
        remarks: `Purchase Return ${returnRecord.returnNumber} to ${returnRecord.supplier.name} - Reason: ${returnRecord.returnReason}`,
        tx,
      });
    }

    // 2. Supplier Ledger Entry (Debit reduces Supplier Payable liability)
    await SupplierLedgerEngine.recordLedgerEntry({
      storeId: returnRecord.storeId,
      supplierId: returnRecord.supplierId,
      purchaseInvoiceId: returnRecord.purchaseInvoiceId || undefined,
      transactionType: "Purchase Return",
      referenceNumber: returnRecord.returnNumber,
      debit: grandTotalNum,
      credit: 0,
      description: `Purchase Return ${returnRecord.returnNumber} - Reason: ${returnRecord.returnReason}`,
      userId,
      transactionDate: returnRecord.returnDate,
      tx,
    });

    // 3. Accounts Payable Adjustment
    if (returnRecord.purchaseInvoiceId) {
      const inv = await tx.purchaseInvoice.findUnique({ where: { id: returnRecord.purchaseInvoiceId } });
      if (inv) {
        const newOutstanding = Math.max(0, Number(inv.outstandingAmount) - grandTotalNum);
        const newStatus = newOutstanding <= 0.01 ? "Paid" : inv.paymentStatus;
        await tx.purchaseInvoice.update({
          where: { id: returnRecord.purchaseInvoiceId },
          data: {
            outstandingAmount: newOutstanding,
            paymentStatus: newStatus,
          },
        });
      }
    }

    const openPayable = await tx.supplierPayable.findFirst({
      where: {
        storeId: returnRecord.storeId,
        supplierId: returnRecord.supplierId,
        amountOutstanding: { gt: 0 },
      },
      orderBy: { dueDate: "asc" },
    });

    if (openPayable) {
      const newOutstanding = Math.max(0, Number(openPayable.amountOutstanding) - grandTotalNum);
      const newStatus = newOutstanding <= 0.01 ? "Paid" : openPayable.status;
      await tx.supplierPayable.update({
        where: { id: openPayable.id },
        data: {
          amountOutstanding: newOutstanding,
          status: newStatus,
        },
      });
    }

    // 4. General Ledger Posting
    // Debit: Accounts Payable (2000) -> grandTotal
    // Credit: Inventory Asset (1200) -> taxableAmount
    // Credit: Input GST (1210) -> total tax (Reverses Input GST Tax Credit!)
    await postVoucherTransaction({
      storeId: returnRecord.storeId,
      userId,
      voucherNumber: returnRecord.returnNumber,
      voucherType: "Purchase Return",
      referenceType: "PurchaseReturn",
      referenceId: returnRecord.id,
      transactionDate: returnRecord.returnDate,
      supplierId: returnRecord.supplierId,
      description: `Purchase Return ${returnRecord.returnNumber} to ${returnRecord.supplier.name}`,
      lines: [
        {
          accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
          debit: grandTotalNum,
          credit: 0,
          description: `Debit Accounts Payable Liability - ${returnRecord.supplier.name}`,
        },
        {
          accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
          debit: 0,
          credit: taxableNum,
          description: `Credit Inventory Asset for returned stock`,
        },
        {
          accountCode: ACCOUNT_CODES.INPUT_GST,
          debit: 0,
          credit: taxNum,
          description: `Credit Input GST Tax Reversal`,
        },
      ],
      tx,
    });

    // Update status to Posted
    await tx.purchaseReturn.update({
      where: { id: returnId },
      data: { status: "Posted" },
    });
  }

  /**
   * Post a Draft Purchase Return
   */
  static async postReturn(returnId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const returnRecord = await tx.purchaseReturn.findUnique({ where: { id: returnId } });
      if (!returnRecord) throw new Error("Purchase Return record not found.");
      if (returnRecord.status === "Posted" || returnRecord.status === "Cancelled") {
        throw new Error(`Return is already ${returnRecord.status}.`);
      }

      await this.executePostings(returnId, userId, tx);
      return tx.purchaseReturn.findUnique({ where: { id: returnId } });
    });
  }

  /**
   * Approve a Purchase Return
   */
  static async approveReturn(returnId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const returnRecord = await tx.purchaseReturn.findUnique({ where: { id: returnId } });
      if (!returnRecord) throw new Error("Purchase Return record not found.");

      const updated = await tx.purchaseReturn.update({
        where: { id: returnId },
        data: {
          approvalStatus: "Approved",
          approvedBy: userId,
        },
      });

      await createAuditLog({
        userId,
        module: "Purchase Returns",
        action: "Approve",
        description: `Approved Purchase Return ${returnRecord.returnNumber}`,
        referenceId: returnRecord.id,
        tx,
      });

      return updated;
    });
  }

  /**
   * Cancel a Purchase Return & Reverse Postings
   */
  static async cancelReturn(returnId: string, userId: string, reason: string) {
    return prisma.$transaction(async (tx) => {
      const returnRecord = await tx.purchaseReturn.findUnique({
        where: { id: returnId },
        include: { supplier: true, items: true },
      });

      if (!returnRecord) throw new Error("Purchase Return record not found.");
      if (returnRecord.status === "Cancelled") throw new Error("Return is already cancelled.");

      const isWasPosted = returnRecord.status === "Posted";
      const grandTotalNum = Number(returnRecord.grandTotal);
      const taxableNum = Number(returnRecord.taxableAmount);
      const taxNum = Number(returnRecord.cgst) + Number(returnRecord.sgst) + Number(returnRecord.igst);

      // Update status to Cancelled
      await tx.purchaseReturn.update({
        where: { id: returnId },
        data: {
          status: "Cancelled",
          remarks: returnRecord.remarks ? `${returnRecord.remarks}\n[Cancelled]: ${reason}` : `[Cancelled]: ${reason}`,
        },
      });

      if (isWasPosted) {
        // 1. Restore Inventory Stock — routed through InventoryEngine.processReturnByBatch
        // (reverse: true) for the same reason as executePostings above. See BUG-009.
        const cancelBatchedItems = returnRecord.items
          .filter((item: any) => item.batchId)
          .map((item: any) => ({
            productId: item.productId,
            batchId: item.batchId,
            quantity: Math.round(Number(item.quantityReturned)),
          }));

        if (cancelBatchedItems.length > 0) {
          await InventoryEngine.processReturnByBatch({
            userId,
            items: cancelBatchedItems,
            referenceId: returnRecord.id,
            remarks: `Reversal of Purchase Return ${returnRecord.returnNumber}`,
            reverse: true,
            tx,
          });
        }

        // 2. Record Supplier Ledger Credit Entry (Restores liability)
        await SupplierLedgerEngine.recordLedgerEntry({
          storeId: returnRecord.storeId,
          supplierId: returnRecord.supplierId,
          transactionType: "Manual Adjustment",
          referenceNumber: `REV-${returnRecord.returnNumber}`,
          debit: 0,
          credit: grandTotalNum,
          description: `Purchase Return Reversal: ${reason}`,
          userId,
          tx,
        });

        // 3. GL Reversal Voucher
        // Debit: Inventory Asset (1200) & Input GST (1210)
        // Credit: Accounts Payable (2000)
        await postVoucherTransaction({
          storeId: returnRecord.storeId,
          userId,
          voucherNumber: `REV-${returnRecord.returnNumber}`,
          voucherType: "Purchase Return Reversal",
          referenceType: "PurchaseReturn",
          referenceId: returnRecord.id,
          transactionDate: new Date(),
          supplierId: returnRecord.supplierId,
          description: `Reversal of Purchase Return ${returnRecord.returnNumber} - Reason: ${reason}`,
          lines: [
            {
              accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
              debit: taxableNum,
              credit: 0,
              description: `Restore Inventory Asset for cancelled return`,
            },
            {
              accountCode: ACCOUNT_CODES.INPUT_GST,
              debit: taxNum,
              credit: 0,
              description: `Restore Input GST Tax Credit`,
            },
            {
              accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
              debit: 0,
              credit: grandTotalNum,
              description: `Restore Accounts Payable Liability - ${returnRecord.supplier.name}`,
            },
          ],
          tx,
        });
      }

      // Audit Log
      await createAuditLog({
        userId,
        module: "Purchase Returns",
        action: "Cancel",
        description: `Cancelled Purchase Return ${returnRecord.returnNumber} (₹${grandTotalNum.toFixed(2)}). Reason: ${reason}`,
        referenceId: returnRecord.id,
        tx,
      });

      return returnRecord;
    });
  }
}
