import { prisma } from "@/lib/prisma";
import { InventoryEngine } from "@/lib/inventory/InventoryEngine";
import { isSaleTerminalStatus } from "./saleStatus";
import { stockTrackedOnly } from "@/lib/products/unsaved";

export interface CreateSalesReturnInput {
  storeId: string;
  saleId: string;
  warehouseId?: string;
  returnReason?: string;
  refundMethod?: "Cash" | "UPI" | "Card" | "Bank Transfer" | "Customer Credit";
  remarks?: string;
  status?: "Draft" | "Posted" | "Approved";
  createdBy?: string;
  items: {
    saleItemId?: string;
    productId: string;
    quantity: number;
    reason?: string;
    condition?: "Good" | "Damaged" | "Defective";
  }[];
}

export class SalesReturnEngine {
  /**
   * Calculate remaining returnable quantity for each sale item on an invoice
   */
  static async getReturnableItems(saleId: string) {
    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, sellingPrice: true, gstRate: true } }
          }
        },
        returns: {
          where: { status: { in: ["Posted", "Approved"] } },
          include: { items: true }
        }
      }
    });

    if (!sale) return null;

    // Aggregate previously returned quantities per sale item
    const returnedQtyMap: Record<string, number> = {};
    for (const ret of sale.returns) {
      for (const item of ret.items) {
        if (item.saleItemId) {
          returnedQtyMap[item.saleItemId] = (returnedQtyMap[item.saleItemId] || 0) + item.quantity;
        } else if (item.productId) {
          returnedQtyMap[item.productId] = (returnedQtyMap[item.productId] || 0) + item.quantity;
        }
      }
    }

    const returnableItems = sale.items.map(item => {
      const returnedQty = returnedQtyMap[item.id] || returnedQtyMap[item.productId] || 0;
      const maxReturnable = Math.max(0, item.quantity - returnedQty);
      const sellingPrice = Number(item.sellingPrice);
      const discountPercent = Number(item.discountPercent || 0);
      const cgst = Number(item.cgst || 0);
      const sgst = Number(item.sgst || 0);
      // BUG-005 fix (see docs/audit/BUG_AND_ERROR_REPORT.md): this used to return
      // `cgst + sgst` — an absolute ₹ amount — under a field named `taxPercent`. Derive the
      // actual effective GST rate the same way `createReturn` already does further down
      // (dividing the line's stored absolute tax by its own taxable base), so the field
      // genuinely holds a percentage.
      const saleLineSubtotal = item.quantity * sellingPrice * (1 - discountPercent / 100);
      const taxPercent =
        cgst + sgst > 0 && saleLineSubtotal > 0 ? ((cgst + sgst) / saleLineSubtotal) * 100 : 0;
      return {
        saleItemId: item.id,
        productId: item.productId,
        productName: item.product.name,
        sku: item.product.sku,
        originalQuantity: item.quantity,
        previouslyReturnedQuantity: returnedQty,
        maxReturnableQuantity: maxReturnable,
        sellingPrice,
        discountPercent,
        taxPercent: Number(taxPercent.toFixed(4)),
      };
    });

    return {
      sale,
      items: returnableItems
    };
  }

  /**
   * Create and post/save a customer sales return
   */
  static async createReturn(input: CreateSalesReturnInput) {
    const {
      storeId,
      saleId,
      warehouseId,
      returnReason = "Customer Return",
      refundMethod = "Cash",
      remarks,
      status = "Posted",
      createdBy,
      items
    } = input;

    // 1. Fetch sale with existing returns
    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        items: true,
        customer: true,
        returns: {
          where: { status: { in: ["Posted", "Approved"] } },
          include: { items: true }
        }
      }
    });

    if (!sale) {
      throw new Error(`Sale Invoice with ID '${saleId}' not found.`);
    }

    // Checks every terminal status (Void/Voided/Cancelled/Refunded/Returned), not just the
    // literal string "Cancelled" — see BUG-003 in docs/audit/BUG_AND_ERROR_REPORT.md: a sale
    // voided via PUT /api/sales/[id] with "Void" or "Voided" used to still be returnable here.
    if (isSaleTerminalStatus(sale.status)) {
      throw new Error(`Cannot process sales return against a ${sale.status} sale invoice.`);
    }

    // 2. Validate return quantities against original sale
    const returnedQtyMap: Record<string, number> = {};
    for (const ret of sale.returns) {
      for (const item of ret.items) {
        if (item.saleItemId) {
          returnedQtyMap[item.saleItemId] = (returnedQtyMap[item.saleItemId] || 0) + item.quantity;
        }
      }
    }

    const returnItemsData: Array<{
      saleItemId?: string;
      productId: string;
      quantity: number;
      unitPrice: number;
      discountPercent: number;
      taxPercent: number;
      taxAmount: number;
      total: number;
      reason?: string;
      condition: string;
    }> = [];

    let calculatedSubtotal = 0;
    let calculatedTaxTotal = 0;

    for (const itemInput of items) {
      const saleItem = sale.items.find(i => i.id === itemInput.saleItemId || i.productId === itemInput.productId);
      if (!saleItem) {
        throw new Error(`Product ${itemInput.productId} was not part of original Sale Invoice #${sale.invoiceNumber}.`);
      }

      const prevReturned = returnedQtyMap[saleItem.id] || 0;
      const maxReturnable = saleItem.quantity - prevReturned;

      if (itemInput.quantity <= 0) {
        continue;
      }

      if (itemInput.quantity > maxReturnable) {
        throw new Error(
          `Requested return quantity (${itemInput.quantity}) exceeds max returnable quantity (${maxReturnable}) for item '${saleItem.id}'. Sold: ${saleItem.quantity}, Previously Returned: ${prevReturned}.`
        );
      }

      const unitPrice = Number(saleItem.sellingPrice);
      const discountPercent = Number(saleItem.discountPercent || 0);
      const lineSubtotal = itemInput.quantity * unitPrice * (1 - discountPercent / 100);
      const cgst = Number(saleItem.cgst || 0);
      const sgst = Number(saleItem.sgst || 0);
      const saleSubtotal = saleItem.quantity * unitPrice * (1 - discountPercent / 100);
      const taxPercent = (cgst + sgst) > 0 && saleSubtotal > 0 ? ((cgst + sgst) / saleSubtotal) * 100 : 0;
      const lineTax = lineSubtotal * (taxPercent / 100);
      const lineTotal = lineSubtotal + lineTax;

      calculatedSubtotal += lineSubtotal;
      calculatedTaxTotal += lineTax;

      returnItemsData.push({
        saleItemId: saleItem.id,
        productId: itemInput.productId,
        quantity: itemInput.quantity,
        unitPrice,
        discountPercent,
        taxPercent,
        taxAmount: Number(lineTax.toFixed(2)),
        total: Number(lineTotal.toFixed(2)),
        reason: itemInput.reason || returnReason,
        condition: itemInput.condition || "Good",
      });
    }

    if (returnItemsData.length === 0) {
      throw new Error("At least one valid item with return quantity > 0 is required.");
    }

    const grandTotal = Number((calculatedSubtotal + calculatedTaxTotal).toFixed(2));
    const effectiveWarehouseId = warehouseId || (await SalesReturnEngine.getDefaultWarehouseId(storeId));

    // Generate Return Number
    const count = await prisma.salesReturn.count({ where: { storeId } });
    const returnNumber = `SR-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(count + 1).padStart(4, "0")}`;

    // Execute Prisma Transaction
    const result = await prisma.$transaction(async (tx) => {
      const salesReturn = await tx.salesReturn.create({
        data: {
          returnNumber,
          storeId,
          customerId: sale.customerId,
          saleId: sale.id,
          warehouseId: effectiveWarehouseId,
          returnReason,
          subtotal: Number(calculatedSubtotal.toFixed(2)),
          taxAmount: Number(calculatedTaxTotal.toFixed(2)),
          discountAmount: 0.00,
          grandTotal,
          refundMethod,
          refundStatus: refundMethod === "Customer Credit" ? "Credited" : (status === "Posted" ? "Refunded" : "Pending"),
          status,
          remarks,
          createdById: createdBy,
          items: {
            create: returnItemsData
          }
        },
        include: {
          items: { include: { product: true } },
          customer: true,
          sale: true
        }
      });

      // Post Inventory & Financials ONLY if status is Posted or Approved
      if (status === "Posted" || status === "Approved") {
        await SalesReturnEngine.processPostEffects(tx, salesReturn, sale, effectiveWarehouseId, createdBy);
      }

      return salesReturn;
    });

    return result;
  }

  /**
   * Helper to post stock & accounting effects when return is posted/approved
   */
  private static async processPostEffects(
    tx: any,
    salesReturn: any,
    sale: any,
    warehouseId: string | null,
    userId?: string
  ) {
    // A. Update Inventory Stock
    // Routed through InventoryEngine.processReturn (batch-level update + syncInventory)
    // instead of writing Inventory.currentStock directly — see BUG-001 in
    // docs/audit/BUG_AND_ERROR_REPORT.md: the old direct-write here never credited the
    // InventoryBatch the goods came from, so the very next sale/purchase/adjustment on the
    // same product would recompute Inventory.currentStock from batches and silently erase
    // the returned stock.
    const returnedStock: any[] = await stockTrackedOnly<any>(tx, salesReturn.items);
    if (warehouseId && returnedStock.length > 0) {
      await InventoryEngine.processReturn({
        storeId: salesReturn.storeId,
        warehouseId,
        userId: userId || salesReturn.createdById || "system",
        items: returnedStock.map((item: any) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        referenceType: "Sale",
        referenceId: salesReturn.id,
        remarks: `Sales Return #${salesReturn.returnNumber} against Invoice #${sale.invoiceNumber}`,
        returnType: "Sales Return",
        tx,
      });
    }

    // B. Customer Financials & Ledger Adjustment
    if (salesReturn.customerId) {
      const customer = await tx.customer.findUnique({ where: { id: salesReturn.customerId } });
      if (customer) {
        const currentOutstanding = Number(customer.outstandingCredit || 0);
        const returnAmount = Number(salesReturn.grandTotal);

        let newOutstanding = currentOutstanding;
        if (sale.paymentMode === "Credit" || currentOutstanding > 0) {
          newOutstanding = Math.max(0, currentOutstanding - returnAmount);

          await tx.customer.update({
            where: { id: customer.id },
            data: { outstandingCredit: newOutstanding }
          });

          // Adjust open receivable balance if available
          const receivable = await tx.customerReceivable.findFirst({
            where: { invoiceId: sale.id, customerId: customer.id }
          });

          if (receivable) {
            const currentRecBal = Number(receivable.amountOutstanding || 0);
            const newRecBal = Math.max(0, currentRecBal - returnAmount);
            await tx.customerReceivable.update({
              where: { id: receivable.id },
              data: {
                amountOutstanding: newRecBal,
                amountPaid: Number(receivable.amountPaid) + Math.min(currentRecBal, returnAmount),
                status: newRecBal === 0 ? "Paid" : "Partially Paid"
              }
            });
          }
        }

        // Create Customer Ledger Entry
        await tx.customerLedger.create({
          data: {
            customerId: customer.id,
            date: salesReturn.returnDate,
            referenceType: "Sales Return",
            referenceNo: salesReturn.returnNumber,
            description: `Sales Return #${salesReturn.returnNumber} against Invoice #${sale.invoiceNumber}`,
            debit: 0.00,
            credit: returnAmount,
            balance: newOutstanding,
          }
        });
      }
    }

    // C. Refund Record Creation (Outward Payment for Cash / Bank Refund)
    if (salesReturn.refundMethod !== "Customer Credit" && userId) {
      await tx.payment.create({
        data: {
          storeId: salesReturn.storeId,
          direction: "Outward",
          customerId: salesReturn.customerId,
          method: salesReturn.refundMethod,
          amount: salesReturn.grandTotal,
          referenceNo: salesReturn.returnNumber,
          notes: `Refund for Sales Return #${salesReturn.returnNumber}`,
          userId,
        }
      });
    }
  }

  /**
   * Cancel a posted sales return and reverse stock/financial effects
   */
  static async cancelReturn(returnId: string, userId: string) {
    const salesReturn = await prisma.salesReturn.findUnique({
      where: { id: returnId },
      include: { items: true, sale: true }
    });

    if (!salesReturn) {
      throw new Error(`Sales Return '${returnId}' not found.`);
    }

    if (salesReturn.status === "Cancelled") {
      throw new Error(`Sales Return '${salesReturn.returnNumber}' is already cancelled.`);
    }

    const wasPosted = salesReturn.status === "Posted" || salesReturn.status === "Approved";

    return await prisma.$transaction(async (tx) => {
      if (wasPosted && salesReturn.warehouseId) {
        // Reverse Inventory Stock — routed through InventoryEngine.processReturn(reverse: true)
        // so the InventoryBatch this return had credited is correctly debited again, and
        // Inventory.currentStock stays derived from batch sums rather than hand-edited. See
        // BUG-001 in docs/audit/BUG_AND_ERROR_REPORT.md.
        await InventoryEngine.processReturn({
          storeId: salesReturn.storeId,
          warehouseId: salesReturn.warehouseId,
          userId,
          items: (await stockTrackedOnly<any>(tx, salesReturn.items)).map((item: any) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          referenceType: "Sale",
          referenceId: salesReturn.id,
          remarks: `Reversal of Sales Return #${salesReturn.returnNumber}`,
          returnType: "Sales Return",
          reverse: true,
          tx,
        });

        // Reverse Customer Balance & Outstanding
        if (salesReturn.customerId) {
          const customer = await tx.customer.findUnique({ where: { id: salesReturn.customerId } });
          if (customer) {
            const currentOutstanding = Number(customer.outstandingCredit || 0);
            const returnAmount = Number(salesReturn.grandTotal);
            const newOutstanding = currentOutstanding + returnAmount;

            await tx.customer.update({
              where: { id: customer.id },
              data: { outstandingCredit: newOutstanding }
            });

            await tx.customerLedger.create({
              data: {
                customerId: customer.id,
                date: new Date(),
                referenceType: "Sales Return Cancellation",
                referenceNo: salesReturn.returnNumber,
                description: `Cancellation of Sales Return #${salesReturn.returnNumber}`,
                debit: returnAmount,
                credit: 0.00,
                balance: newOutstanding,
              }
            });
          }
        }
      }

      // Update Return Status
      const updatedReturn = await tx.salesReturn.update({
        where: { id: returnId },
        data: { status: "Cancelled", refundStatus: "Cancelled" }
      });

      return updatedReturn;
    });
  }

  private static async getDefaultWarehouseId(storeId: string): Promise<string | null> {
    const wh = await prisma.warehouse.findFirst({ where: { storeId, status: "Active" } });
    return wh ? wh.id : null;
  }
}
