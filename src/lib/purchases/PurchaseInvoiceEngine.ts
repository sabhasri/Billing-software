import { prisma } from "@/lib/prisma";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { SupplierLedgerEngine } from "@/lib/purchases/SupplierLedgerEngine";

export interface PurchaseInvoiceItemInput {
  goodsReceiptItemId?: string;
  productId: string;
  quantity: number;
  purchasePrice: number;
  discountPercent?: number;
  taxPercent?: number;
  remarks?: string;
}

export interface CreatePurchaseInvoiceInput {
  storeId: string;
  userId: string;
  supplierInvoiceNumber: string;
  goodsReceiptId?: string;
  purchaseOrderId?: string;
  supplierId: string;
  warehouseId: string;
  invoiceDate?: Date | string;
  dueDate?: Date | string;
  paymentTerms?: string;
  freightCharges?: number;
  otherCharges?: number;
  discountAmount?: number;
  notes?: string;
  isInclusiveTax?: boolean;
  status?: "Draft" | "Posted";
  items: PurchaseInvoiceItemInput[];
}

export class PurchaseInvoiceEngine {
  /**
   * Auto-generate sequential invoice number PINV-000001
   */
  static async generateInvoiceNumber(storeId: string, tx?: any): Promise<string> {
    const db = tx || prisma;
    const count = await db.purchaseInvoice.count({ where: { storeId } });
    const nextNum = count + 1;
    return `PINV-${nextNum.toString().padStart(6, "0")}`;
  }

  /**
   * Create & Post Purchase Invoice directly from a GRN in a single transaction
   */
  static async createFromGRN(goodsReceiptId: string, userId: string, supplierInvoiceNumber: string) {
    if (!supplierInvoiceNumber || !supplierInvoiceNumber.trim()) {
      throw new Error("Supplier Invoice Number is required.");
    }

    const cleanSuppInvoiceNo = supplierInvoiceNumber.trim();

    return prisma.$transaction(async (tx) => {
      // 1. Fetch GRN record with items, product, supplier, warehouse
      const grn = await tx.goodsReceiptNote.findUnique({
        where: { id: goodsReceiptId },
        include: {
          items: {
            include: {
              product: true,
            },
          },
          supplier: true,
          warehouse: true,
        },
      });

      if (!grn) throw new Error("Goods Receipt Note (GRN) not found.");
      if (grn.status === "Cancelled") throw new Error("Cannot create invoice from a cancelled GRN.");
      if (grn.status === "Invoiced") throw new Error("This Goods Receipt Note has already been marked as Invoiced.");

      const activeItems = grn.items.filter((i: any) => (i.receivedQty || 0) > 0);
      if (activeItems.length === 0) {
        throw new Error("Cannot create invoice from a GRN with zero received items.");
      }

      // Check duplicate supplier invoice number for this supplier
      const existingSupplierInv = await tx.purchaseInvoice.findFirst({
        where: {
          storeId: grn.storeId,
          supplierId: grn.supplierId,
          supplierInvoiceNumber: cleanSuppInvoiceNo,
          status: { not: "Cancelled" },
        },
      });

      if (existingSupplierInv) {
        throw new Error(`Supplier Invoice Number "${cleanSuppInvoiceNo}" already exists for supplier "${grn.supplier.name}".`);
      }

      // Calculate Line Items & Taxes
      let totalSubtotal = 0;
      let totalTaxAmount = 0;

      const invoiceItems = activeItems.map((item: any) => {
        const qty = Number(item.receivedQty || 0);
        const price = Number(item.purchasePrice || item.product?.purchasePrice || 0);
        const taxPct = Number(item.taxPercent || item.product?.gstRate || 0);

        const gross = qty * price;
        const tax = (gross * taxPct) / 100;
        const lineTotal = gross + tax;

        totalSubtotal += gross;
        totalTaxAmount += tax;

        return {
          goodsReceiptItemId: item.id,
          productId: item.productId,
          quantity: qty,
          purchasePrice: price,
          discountPercent: 0,
          taxPercent: taxPct,
          taxableValue: Number(gross.toFixed(2)),
          taxAmount: Number(tax.toFixed(2)),
          lineTotal: Number(lineTotal.toFixed(2)),
        };
      });

      const cgst = Number((totalTaxAmount / 2).toFixed(2));
      const sgst = Number((totalTaxAmount / 2).toFixed(2));
      const igst = 0;

      const freight = Number(grn.freightCharges || 0);
      const other = Number(grn.otherCharges || 0);
      const totalBeforeRound = totalSubtotal + totalTaxAmount + freight + other;
      const grandTotal = Math.round(totalBeforeRound);
      const roundOff = Number((grandTotal - totalBeforeRound).toFixed(2));

      // Generate invoice number e.g. PINV-000001
      const count = await tx.purchaseInvoice.count({ where: { storeId: grn.storeId } });
      const invoiceNumber = `PINV-${(count + 1).toString().padStart(6, "0")}`;

      const invoiceDate = new Date();
      const dueDate = new Date(invoiceDate.getTime() + 30 * 86400000);

      // Create PurchaseInvoice record
      const invoice = await tx.purchaseInvoice.create({
        data: {
          storeId: grn.storeId,
          invoiceNumber,
          supplierInvoiceNumber: cleanSuppInvoiceNo,
          purchaseOrderId: grn.purchaseOrderId || null,
          goodsReceiptId: grn.id,
          supplierId: grn.supplierId,
          warehouseId: grn.warehouseId,
          invoiceDate,
          dueDate,
          paymentTerms: "Net 30",
          subtotal: Number(totalSubtotal.toFixed(2)),
          discountAmount: 0,
          freightCharges: freight,
          otherCharges: other,
          taxableAmount: Number(totalSubtotal.toFixed(2)),
          cgst,
          sgst,
          igst,
          roundOff,
          grandTotal: Number(grandTotal.toFixed(2)),
          amountPaid: 0,
          outstandingAmount: Number(grandTotal.toFixed(2)),
          paymentStatus: "Unpaid",
          status: "Posted",
          notes: `Generated from GRN ${grn.grnNumber}`,
          createdBy: userId,
          approvedBy: userId,
          items: {
            create: invoiceItems,
          },
        },
      });

      // Mark source GRN as Invoiced in SAME transaction
      await tx.goodsReceiptNote.update({
        where: { id: grn.id },
        data: {
          status: "Invoiced",
          invoiceNumber: cleanSuppInvoiceNo,
          invoiceDate,
        },
      });

      // Create SupplierPayable record
      await tx.supplierPayable.create({
        data: {
          storeId: grn.storeId,
          supplierId: grn.supplierId,
          purchaseId: grn.purchaseOrderId || undefined,
          billNumber: cleanSuppInvoiceNo,
          billDate: invoiceDate,
          dueDate,
          creditTerms: "Net 30",
          billAmount: grandTotal,
          amountPaid: 0,
          amountOutstanding: grandTotal,
          status: "Open",
          notes: `Purchase Invoice ${invoiceNumber} from GRN ${grn.grnNumber}`,
        },
      });

      // Record SupplierLedger credit entry (increases supplier payable)
      await SupplierLedgerEngine.recordLedgerEntry({
        storeId: grn.storeId,
        supplierId: grn.supplierId,
        purchaseInvoiceId: invoice.id,
        transactionType: "Purchase Invoice",
        referenceNumber: invoiceNumber,
        debit: 0,
        credit: grandTotal,
        description: `Purchase Invoice ${invoiceNumber} (Supplier Ref: ${cleanSuppInvoiceNo})`,
        userId,
        transactionDate: invoiceDate,
        tx,
      });

      // Post GL accounting voucher.
      //
      // BUG-007 fix: this invoice is matched to GRN #${grn.grnNumber}, which already posted
      // Dr Inventory Asset / Dr Input GST / Cr GR/IR Clearing when the goods were received
      // (PurchaseEngine.createGRN). Re-debiting Inventory Asset & Input GST here would
      // double-book them. Instead, clear the GR/IR suspense entry the GRN created, absorb any
      // variance between the GRN's recorded value and this invoice's own line items (plus any
      // freight/other charges/round-off added only at invoice time, which the GRN never
      // posted) through Inventory Asset, and credit the real Accounts Payable liability.
      const taxNum = cgst + sgst + igst;
      const grnClearingAmount = Number(grn.subtotal) + Number(grn.taxAmount);
      const invoiceCoreAmount = Number(totalSubtotal.toFixed(2)) + Number(totalTaxAmount.toFixed(2));
      const variance = Number((invoiceCoreAmount - grnClearingAmount).toFixed(2));
      const freightOtherRound = Number((freight + other + roundOff).toFixed(2));
      const netInventoryAdjustment = Number((variance + freightOtherRound).toFixed(2));

      await postVoucherTransaction({
        storeId: grn.storeId,
        userId,
        voucherNumber: invoiceNumber,
        voucherType: "Purchase Invoice",
        referenceType: "PurchaseInvoice",
        referenceId: invoice.id,
        transactionDate: invoiceDate,
        supplierId: grn.supplierId,
        warehouseId: grn.warehouseId,
        description: `Purchase Invoice ${invoiceNumber} for ${grn.supplier.name} (GRN Ref: ${grn.grnNumber}) - clears GR/IR Clearing`,
        lines: [
          {
            accountCode: ACCOUNT_CODES.GRN_CLEARING,
            debit: Number(grnClearingAmount.toFixed(2)),
            credit: 0,
            description: `Clear GR/IR Clearing - GRN #${grn.grnNumber}`,
          },
          ...(netInventoryAdjustment > 0.004
            ? [
                {
                  accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
                  debit: netInventoryAdjustment,
                  credit: 0,
                  description: `Freight/Other Charges + Invoice Variance - Inv ${invoiceNumber}`,
                },
              ]
            : []),
          ...(netInventoryAdjustment < -0.004
            ? [
                {
                  accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
                  debit: 0,
                  credit: -netInventoryAdjustment,
                  description: `Invoice Variance Credit - Inv ${invoiceNumber}`,
                },
              ]
            : []),
          {
            accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
            debit: 0,
            credit: Number(grandTotal.toFixed(2)),
            description: `Accounts Payable - ${grn.supplier.name}`,
          },
        ],
        tx,
      });

      // Audit Log
      await createAuditLog({
        userId,
        module: "Purchase Invoice",
        action: "Create",
        description: `Created & Posted Purchase Invoice ${invoiceNumber} from GRN ${grn.grnNumber}`,
        referenceId: invoice.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId: grn.storeId,
        userId,
        title: "Purchase Invoice Posted",
        message: `Invoice ${invoiceNumber} posted from GRN ${grn.grnNumber}. Total: ₹${grandTotal.toFixed(2)}`,
        type: "success",
        module: "Purchases",
        referenceId: invoice.id,
      });

      return invoice;
    });
  }

  /**
   * Create Purchase Invoice (Manual or from GRN)
   */
  static async createInvoice(input: CreatePurchaseInvoiceInput) {
    const {
      storeId,
      userId,
      supplierInvoiceNumber,
      goodsReceiptId,
      purchaseOrderId,
      supplierId,
      warehouseId,
      paymentTerms = "Net 30",
      freightCharges = 0,
      otherCharges = 0,
      discountAmount = 0,
      notes,
      isInclusiveTax = false,
      status = "Draft",
      items,
    } = input;

    if (!supplierInvoiceNumber.trim()) {
      throw new Error("Supplier Invoice Number is required.");
    }
    if (!items || items.length === 0) {
      throw new Error("Purchase invoice must contain at least one line item.");
    }

    return prisma.$transaction(async (tx) => {
      // Validate Supplier & Warehouse
      const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (!supplier) throw new Error("Supplier not found.");

      const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId } });
      if (!warehouse) throw new Error("Warehouse not found.");

      // Check for duplicate supplier invoice number for this supplier
      const existingSupplierInv = await tx.purchaseInvoice.findFirst({
        where: { storeId, supplierId, supplierInvoiceNumber, status: { not: "Cancelled" } },
      });
      if (existingSupplierInv) {
        throw new Error(`Supplier Invoice Number "${supplierInvoiceNumber}" already exists for supplier "${supplier.name}".`);
      }

      // If GRN provided, validate GRN and quantities
      let grnRecord: any = null;
      if (goodsReceiptId) {
        grnRecord = await tx.goodsReceiptNote.findUnique({
          where: { id: goodsReceiptId },
          include: { items: true },
        });
        if (!grnRecord) throw new Error("Referenced Goods Receipt Note (GRN) not found.");
        if (grnRecord.status === "Cancelled") {
          throw new Error("Cannot create invoice from a cancelled GRN.");
        }
        if (grnRecord.status === "Invoiced") {
          throw new Error(`GRN ${grnRecord.grnNumber} has already been invoiced.`);
        }
        const existingGRNInv = await tx.purchaseInvoice.findFirst({
          where: { goodsReceiptId, status: { not: "Cancelled" } },
        });
        if (existingGRNInv) {
          throw new Error(`An active purchase invoice (${existingGRNInv.invoiceNumber}) already exists for GRN ${grnRecord.grnNumber}.`);
        }
      }

      // Calculate Line Items & Taxes
      let totalSubtotal = 0;
      let totalTaxable = 0;
      let totalTaxAmount = 0;

      const processedItems = items.map((item) => {
        const qty = Number(item.quantity);
        const price = Number(item.purchasePrice);
        const discPct = Number(item.discountPercent || 0);
        const taxPct = Number(item.taxPercent || 0);

        if (qty <= 0) throw new Error("Line item quantity must be greater than zero.");
        if (price < 0) throw new Error("Purchase price cannot be negative.");

        const gross = qty * price;
        const discAmount = (gross * discPct) / 100;
        const lineTaxable = gross - discAmount;

        let tax = 0;
        if (isInclusiveTax) {
          tax = lineTaxable - lineTaxable / (1 + taxPct / 100);
        } else {
          tax = (lineTaxable * taxPct) / 100;
        }

        const lineTotal = lineTaxable + (isInclusiveTax ? 0 : tax);

        totalSubtotal += gross;
        totalTaxable += lineTaxable;
        totalTaxAmount += tax;

        return {
          goodsReceiptItemId: item.goodsReceiptItemId || null,
          productId: item.productId,
          quantity: qty,
          purchasePrice: price,
          discountPercent: discPct,
          taxPercent: taxPct,
          taxableValue: Number(lineTaxable.toFixed(2)),
          taxAmount: Number(tax.toFixed(2)),
          lineTotal: Number(lineTotal.toFixed(2)),
          remarks: item.remarks || null,
        };
      });

      // Compute GST split (Intra-state vs Inter-state based on supplier state)
      // Assuming Intra-state split CGST 50% / SGST 50%
      const cgst = Number((totalTaxAmount / 2).toFixed(2));
      const sgst = Number((totalTaxAmount / 2).toFixed(2));
      const igst = 0;

      const totalBeforeRound = totalTaxable + totalTaxAmount + freightCharges + otherCharges - discountAmount;
      const grandTotal = Math.round(totalBeforeRound);
      const roundOff = Number((grandTotal - totalBeforeRound).toFixed(2));

      const invoiceNumber = await this.generateInvoiceNumber(storeId, tx);

      const invoiceDate = input.invoiceDate ? new Date(input.invoiceDate) : new Date();
      const dueDate = input.dueDate
        ? new Date(input.dueDate)
        : new Date(invoiceDate.getTime() + 30 * 86400000);

      // Create PurchaseInvoice record
      const invoice = await tx.purchaseInvoice.create({
        data: {
          storeId,
          invoiceNumber,
          supplierInvoiceNumber,
          purchaseOrderId: purchaseOrderId || grnRecord?.purchaseOrderId || null,
          goodsReceiptId: goodsReceiptId || null,
          supplierId,
          warehouseId,
          invoiceDate,
          dueDate,
          paymentTerms,
          subtotal: Number(totalSubtotal.toFixed(2)),
          discountAmount: Number(discountAmount.toFixed(2)),
          freightCharges: Number(freightCharges.toFixed(2)),
          otherCharges: Number(otherCharges.toFixed(2)),
          taxableAmount: Number(totalTaxable.toFixed(2)),
          cgst,
          sgst,
          igst,
          roundOff,
          grandTotal: Number(grandTotal.toFixed(2)),
          amountPaid: 0,
          outstandingAmount: Number(grandTotal.toFixed(2)),
          paymentStatus: "Unpaid",
          status: "Draft",
          notes: notes || null,
          createdBy: userId,
          items: {
            create: processedItems,
          },
        },
        include: {
          items: { include: { product: true } },
          supplier: true,
          warehouse: true,
        },
      });

      // Audit Log for Creation
      await createAuditLog({
        userId,
        module: "Purchase Invoice",
        action: "Create",
        description: `Created Purchase Invoice ${invoice.invoiceNumber} (Supplier Ref: ${supplierInvoiceNumber}) for ₹${invoice.grandTotal.toFixed(2)}`,
        referenceId: invoice.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId,
        userId,
        title: "Purchase Invoice Created",
        message: `Purchase Invoice ${invoice.invoiceNumber} created for ${supplier.name} (₹${invoice.grandTotal.toFixed(2)})`,
        type: "info",
        module: "Purchases",
        referenceId: invoice.id,
      });

      // If requested status is Posted, execute posting immediately inside transaction
      if (status === "Posted") {
        return await this.postInvoiceInTx(invoice.id, userId, tx);
      }

      return invoice;
    });
  }

  /**
   * Post Purchase Invoice: Updates status to Posted, creates SupplierPayable, posts GL accounting voucher.
   */
  static async postInvoice(invoiceId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      return await this.postInvoiceInTx(invoiceId, userId, tx);
    });
  }

  /**
   * Transactional helper for posting purchase invoice.
   */
  private static async postInvoiceInTx(invoiceId: string, userId: string, tx: any) {
    const invoice = await tx.purchaseInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        supplier: true,
        warehouse: true,
        items: { include: { product: true } },
      },
    });

    if (!invoice) throw new Error("Purchase invoice not found.");
    if (invoice.status === "Posted") throw new Error("Purchase invoice is already posted.");
    if (invoice.status === "Cancelled") throw new Error("Cannot post a cancelled purchase invoice.");

    // Update Invoice Status
    const updatedInvoice = await tx.purchaseInvoice.update({
      where: { id: invoiceId },
      data: {
        status: "Posted",
        approvedBy: userId,
      },
    });

    // Mark linked GRN as Invoiced if present
    if (invoice.goodsReceiptId) {
      await tx.goodsReceiptNote.update({
        where: { id: invoice.goodsReceiptId },
        data: {
          status: "Invoiced",
          invoiceNumber: invoice.supplierInvoiceNumber,
          invoiceDate: invoice.invoiceDate,
        },
      });
    }

    // Create / Update SupplierPayable record for Accounts Payable
    const payable = await tx.supplierPayable.create({
      data: {
        storeId: invoice.storeId,
        supplierId: invoice.supplierId,
        purchaseId: invoice.purchaseOrderId || undefined,
        billNumber: invoice.supplierInvoiceNumber || invoice.invoiceNumber,
        billDate: invoice.invoiceDate,
        dueDate: invoice.dueDate,
        creditTerms: invoice.paymentTerms || "Net 30",
        billAmount: invoice.grandTotal,
        amountPaid: 0,
        amountOutstanding: invoice.grandTotal,
        status: "Open",
        notes: `Purchase Invoice ${invoice.invoiceNumber} (Supplier Inv: ${invoice.supplierInvoiceNumber})`,
      },
    });

    // Record Supplier Ledger Credit Entry (Increases Supplier Payable)
    await SupplierLedgerEngine.recordLedgerEntry({
      storeId: invoice.storeId,
      supplierId: invoice.supplierId,
      purchaseInvoiceId: invoice.id,
      transactionType: "Purchase Invoice",
      referenceNumber: invoice.invoiceNumber,
      debit: 0,
      credit: Number(invoice.grandTotal),
      description: `Purchase Invoice ${invoice.invoiceNumber} (Supplier Ref: ${invoice.supplierInvoiceNumber})`,
      userId,
      transactionDate: invoice.invoiceDate,
      tx,
    });

    // General Ledger Posting.
    //
    // BUG-007 fix (see docs/audit/BUG_AND_ERROR_REPORT.md): when this invoice is matched to a
    // GRN, that GRN already posted Dr Inventory Asset / Dr Input GST / Cr GR/IR Clearing at
    // receipt time (PurchaseEngine.createGRN). Re-debiting Inventory Asset & Input GST here
    // would double-book them, which is exactly what this bug was about. So for a GRN-linked
    // invoice we clear the GR/IR Clearing suspense entry instead, absorbing any variance (plus
    // freight/other/round-off, which the GRN never posted) through Inventory Asset. A
    // standalone invoice with no linked GRN keeps the original posting, since nothing was
    // posted for it yet.
    const grandTotalNum = Number(invoice.grandTotal);
    const taxNum = Number(invoice.cgst) + Number(invoice.sgst) + Number(invoice.igst);

    let lines: Array<{ accountCode: string; debit: number; credit: number; description: string }>;
    let voucherDescription: string;

    if (invoice.goodsReceiptId) {
      const grn = await tx.goodsReceiptNote.findUnique({ where: { id: invoice.goodsReceiptId } });
      if (!grn) throw new Error(`Linked Goods Receipt Note not found for invoice ${invoice.invoiceNumber}.`);

      const grnClearingAmount = Number(grn.subtotal) + Number(grn.taxAmount);
      const invoiceCoreAmount = Number(invoice.taxableAmount) + taxNum;
      const variance = Number((invoiceCoreAmount - grnClearingAmount).toFixed(2));
      const freightOtherRound = Number(
        (Number(invoice.freightCharges || 0) + Number(invoice.otherCharges || 0) + Number(invoice.roundOff || 0)).toFixed(2)
      );
      const netInventoryAdjustment = Number((variance + freightOtherRound).toFixed(2));

      voucherDescription = `Purchase Invoice ${invoice.invoiceNumber} for ${invoice.supplier.name} (GRN Ref: ${grn.grnNumber}) - clears GR/IR Clearing`;
      lines = [
        {
          accountCode: ACCOUNT_CODES.GRN_CLEARING,
          debit: Number(grnClearingAmount.toFixed(2)),
          credit: 0,
          description: `Clear GR/IR Clearing - GRN #${grn.grnNumber}`,
        },
        ...(netInventoryAdjustment > 0.004
          ? [
              {
                accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
                debit: netInventoryAdjustment,
                credit: 0,
                description: `Freight/Other Charges + Invoice Variance - Inv ${invoice.invoiceNumber}`,
              },
            ]
          : []),
        ...(netInventoryAdjustment < -0.004
          ? [
              {
                accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
                debit: 0,
                credit: -netInventoryAdjustment,
                description: `Invoice Variance Credit - Inv ${invoice.invoiceNumber}`,
              },
            ]
          : []),
        {
          accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
          debit: 0,
          credit: Number(grandTotalNum.toFixed(2)),
          description: `Accounts Payable Liability - ${invoice.supplier.name}`,
        },
      ];
    } else {
      const inventoryAssetDebit = grandTotalNum - taxNum;
      voucherDescription = `Purchase Invoice ${invoice.invoiceNumber} for ${invoice.supplier.name} (Supplier Ref: ${invoice.supplierInvoiceNumber})`;
      lines = [
        {
          accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
          debit: Number(inventoryAssetDebit.toFixed(2)),
          credit: 0,
          description: `Inventory Purchase - Inv ${invoice.invoiceNumber}`,
        },
        ...(taxNum > 0
          ? [
              {
                accountCode: ACCOUNT_CODES.INPUT_GST,
                debit: Number(taxNum.toFixed(2)),
                credit: 0,
                description: `Input GST Tax Credit - Inv ${invoice.invoiceNumber}`,
              },
            ]
          : []),
        {
          accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
          debit: 0,
          credit: Number(grandTotalNum.toFixed(2)),
          description: `Accounts Payable Liability - ${invoice.supplier.name}`,
        },
      ];
    }

    await postVoucherTransaction({
      storeId: invoice.storeId,
      userId,
      voucherNumber: invoice.invoiceNumber,
      voucherType: "Purchase Invoice",
      referenceType: "PurchaseInvoice",
      referenceId: invoice.id,
      transactionDate: invoice.invoiceDate,
      supplierId: invoice.supplierId,
      warehouseId: invoice.warehouseId,
      description: voucherDescription,
      lines,
      tx,
    });

    // Audit Log
    await createAuditLog({
      userId,
      module: "Purchase Invoice",
      action: "Post",
      description: `Posted Purchase Invoice ${invoice.invoiceNumber}. GL Voucher & Accounts Payable created.`,
      referenceId: invoice.id,
      tx,
    });

    // Notification
    await createNotification({
      storeId: invoice.storeId,
      userId,
      title: "Purchase Invoice Posted",
      message: `Invoice ${invoice.invoiceNumber} posted successfully. Accounts Payable updated with ₹${grandTotalNum.toFixed(2)}.`,
      type: "success",
      module: "Purchases",
      referenceId: invoice.id,
    });

    return updatedInvoice;
  }

  /**
   * Cancel Purchase Invoice
   */
  static async cancelInvoice(invoiceId: string, userId: string, reason: string) {
    return prisma.$transaction(async (tx) => {
      const invoice = await tx.purchaseInvoice.findUnique({
        where: { id: invoiceId },
        include: { supplier: true },
      });

      if (!invoice) throw new Error("Purchase invoice not found.");
      if (invoice.status === "Cancelled") throw new Error("Invoice is already cancelled.");
      if (Number(invoice.amountPaid) > 0) {
        throw new Error("Cannot cancel invoice because payments have already been applied.");
      }

      const isWasPosted = invoice.status === "Posted";

      // Update Invoice Status
      const cancelledInvoice = await tx.purchaseInvoice.update({
        where: { id: invoiceId },
        data: {
          status: "Cancelled",
          notes: invoice.notes ? `${invoice.notes}\n[Cancelled]: ${reason}` : `[Cancelled]: ${reason}`,
        },
      });

      if (isWasPosted) {
        // Record Supplier Ledger Debit Entry (Reduces Supplier Payable)
        await SupplierLedgerEngine.recordLedgerEntry({
          storeId: invoice.storeId,
          supplierId: invoice.supplierId,
          purchaseInvoiceId: invoice.id,
          transactionType: "Manual Adjustment",
          referenceNumber: `REV-${invoice.invoiceNumber}`,
          debit: Number(invoice.grandTotal),
          credit: 0,
          description: `Invoice Cancellation Reversal: ${reason}`,
          userId,
          tx,
        });

        // Delete / Close SupplierPayable record
        await tx.supplierPayable.deleteMany({
          where: { storeId: invoice.storeId, supplierId: invoice.supplierId, billNumber: invoice.supplierInvoiceNumber },
        });

        // GL Reversal Transaction.
        // BUG-007 fix: mirror whichever posting was actually made when this invoice was
        // posted — a GR/IR Clearing reversal for a GRN-linked invoice, or the original
        // Inventory Asset / Input GST reversal for a standalone invoice. See
        // docs/audit/BUG_AND_ERROR_REPORT.md.
        const grandTotalNum = Number(invoice.grandTotal);
        const taxNum = Number(invoice.cgst) + Number(invoice.sgst) + Number(invoice.igst);

        let reversalLines: Array<{ accountCode: string; debit: number; credit: number; description: string }>;

        if (invoice.goodsReceiptId) {
          const grn = await tx.goodsReceiptNote.findUnique({ where: { id: invoice.goodsReceiptId } });
          const grnClearingAmount = grn ? Number(grn.subtotal) + Number(grn.taxAmount) : 0;
          const invoiceCoreAmount = Number(invoice.taxableAmount) + taxNum;
          const variance = Number((invoiceCoreAmount - grnClearingAmount).toFixed(2));
          const freightOtherRound = Number(
            (Number(invoice.freightCharges || 0) + Number(invoice.otherCharges || 0) + Number(invoice.roundOff || 0)).toFixed(2)
          );
          const netInventoryAdjustment = Number((variance + freightOtherRound).toFixed(2));

          reversalLines = [
            {
              accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
              debit: Number(grandTotalNum.toFixed(2)),
              credit: 0,
              description: `Reversal of Accounts Payable - ${invoice.supplier.name}`,
            },
            {
              accountCode: ACCOUNT_CODES.GRN_CLEARING,
              debit: 0,
              credit: Number(grnClearingAmount.toFixed(2)),
              description: `Reversal of GR/IR Clearing release - Inv ${invoice.invoiceNumber}`,
            },
            ...(netInventoryAdjustment > 0.004
              ? [
                  {
                    accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
                    debit: 0,
                    credit: netInventoryAdjustment,
                    description: `Reversal of Freight/Other Charges + Invoice Variance - Inv ${invoice.invoiceNumber}`,
                  },
                ]
              : []),
            ...(netInventoryAdjustment < -0.004
              ? [
                  {
                    accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
                    debit: -netInventoryAdjustment,
                    credit: 0,
                    description: `Reversal of Invoice Variance Credit - Inv ${invoice.invoiceNumber}`,
                  },
                ]
              : []),
          ];
        } else {
          const inventoryAssetCredit = grandTotalNum - taxNum;
          reversalLines = [
            {
              accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE,
              debit: Number(grandTotalNum.toFixed(2)),
              credit: 0,
              description: `Reversal of Accounts Payable - ${invoice.supplier.name}`,
            },
            {
              accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
              debit: 0,
              credit: Number(inventoryAssetCredit.toFixed(2)),
              description: `Reversal of Inventory Purchase - Inv ${invoice.invoiceNumber}`,
            },
            ...(taxNum > 0
              ? [
                  {
                    accountCode: ACCOUNT_CODES.INPUT_GST,
                    debit: 0,
                    credit: Number(taxNum.toFixed(2)),
                    description: `Reversal of Input GST Tax Credit - Inv ${invoice.invoiceNumber}`,
                  },
                ]
              : []),
          ];
        }

        await postVoucherTransaction({
          storeId: invoice.storeId,
          userId,
          voucherNumber: `REV-${invoice.invoiceNumber}`,
          voucherType: "Purchase Invoice Reversal",
          referenceType: "PurchaseInvoice",
          referenceId: invoice.id,
          transactionDate: new Date(),
          supplierId: invoice.supplierId,
          warehouseId: invoice.warehouseId,
          description: `Reversal of Purchase Invoice ${invoice.invoiceNumber} - Reason: ${reason}`,
          lines: reversalLines,
          tx,
        });
      }

      // Audit Log
      await createAuditLog({
        userId,
        module: "Purchase Invoice",
        action: "Cancel",
        description: `Cancelled Purchase Invoice ${invoice.invoiceNumber}. Reason: ${reason}`,
        referenceId: invoice.id,
        tx,
      });

      return cancelledInvoice;
    });
  }
}
