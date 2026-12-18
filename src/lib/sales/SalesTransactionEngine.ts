import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { InventoryEngine } from "@/lib/inventory/InventoryEngine";
import { validateStockAvailability } from "@/lib/inventory/StockValidator";
import { createUnsavedProduct } from "@/lib/products/unsaved";

export interface SaleItemInput {
  productId: string;
  batchId?: string | null;
  quantity: number;
  sellingPrice: number;
  discountPercent?: number;
  cgst?: number;
  sgst?: number;
  total: number;
  // Set for an item billed from an unknown barcode without saving it to Products. It has no
  // stock, so productId is only a placeholder until the hidden record is made.
  unsaved?: { name: string; barcode: string; gstRate: number };
}

// A single payment-mode line for a sale paid across more than one mode (BUG-TBD "split
// payment" feature). See the SalePayment model in schema.prisma for why this is a separate,
// additive concept from the legacy single `paymentMode` field rather than a replacement for it.
export interface SalePaymentLineInput {
  mode: "Cash" | "UPI" | "Card" | "Bank";
  amount: number;
  referenceNo?: string | null;
}

export interface CreateSaleTransactionParams {
  storeId: string;
  userId: string;
  warehouseId?: string;
  customerId?: string | null;
  customerNameFallback?: string | null;
  customerPhoneFallback?: string | null;
  customerEmailFallback?: string | null;
  paymentMode: "Cash" | "UPI" | "Card" | "Credit" | "Split";
  // When supplied with 2+ entries, this sale is paid across multiple modes and the lines must
  // sum to exactly `total` (within a 1-paisa rounding tolerance) — a split sale with a genuine
  // amount left outstanding is deliberately not supported; use paymentMode "Credit" for that
  // instead. When omitted (or given a single entry), behavior is identical to before this
  // field existed: `paymentMode` alone drives everything, no SalePayment rows are created.
  payments?: SalePaymentLineInput[];
  subtotal: number;
  discountAmount?: number;
  discountTotal?: number;
  cgst?: number;
  cgstTotal?: number;
  sgst?: number;
  sgstTotal?: number;
  roundOff?: number;
  total: number;
  notes?: string;
  idempotencyKey?: string;
  items: SaleItemInput[];
  tx?: any;
}

export interface CreateSaleTransactionResult {
  success: boolean;
  sale: {
    id: string;
    invoiceNumber: string;
    total: number;
    roundOff?: number;
    paymentMode: string;
    payments?: { mode: string; amount: number; referenceNo: string | null }[];
    status: string;
    date: Date;
  };
  errors?: string[];
  details?: any;
}

export class SalesTransactionEngine {
  /**
   * Main entry point to create an atomic, validated POS Sale Transaction.
   */
  static async createSale(params: CreateSaleTransactionParams): Promise<CreateSaleTransactionResult> {
    const db = params.tx ?? prisma;

    // 1. Fetch Store
    const store = await db.store.findUnique({ where: { id: params.storeId } });
    if (!store) {
      throw new Error(`Store with ID "${params.storeId}" not found.`);
    }

    // 2. Fetch User
    const user = await db.user.findUnique({ where: { id: params.userId } });
    if (!user) {
      throw new Error(`User with ID "${params.userId}" not found.`);
    }

    // 3. Resolve Warehouse
    let warehouseId = params.warehouseId;
    if (!warehouseId) {
      const defaultWh = await db.warehouse.findFirst({ where: { storeId: store.id, isDefault: true } });
      warehouseId = defaultWh ? defaultWh.id : (await db.warehouse.findFirst({ where: { storeId: store.id } }))?.id;
    }
    if (!warehouseId) {
      const newWh = await db.warehouse.create({
        data: { storeId: store.id, name: "Main Store", isDefault: true },
      });
      warehouseId = newWh.id;
    }

    // 4. Validate Customer (if credit sale or customerId supplied)
    if (params.paymentMode === "Credit" && !params.customerId) {
      throw new Error("Credit sales require a valid customer account.");
    }

    if (params.customerId) {
      const customer = await db.customer.findUnique({ where: { id: params.customerId } });
      if (!customer) {
        throw new Error(`Customer with ID "${params.customerId}" not found.`);
      }
    }

    // 4.2. Split-payment validation. A sale is only treated as "split" when 2+ payment lines
    // are supplied — a single-entry `payments` array (or none at all) behaves exactly like the
    // legacy single-paymentMode path below and creates no SalePayment rows.
    const splitPayments: SalePaymentLineInput[] | null =
      params.payments && params.payments.length > 1 ? params.payments : null;

    if (splitPayments) {
      if (params.paymentMode === "Credit") {
        throw new Error(
          "Split payment cannot be combined with Credit. Record a single Credit sale instead, or use split payment only when the full amount is being collected now."
        );
      }
      for (const line of splitPayments) {
        if (!(line.amount > 0)) {
          throw new Error("Each split payment line must have an amount greater than zero.");
        }
      }
      const splitSum = splitPayments.reduce((sum, p) => sum + p.amount, 0);
      if (Math.abs(splitSum - params.total) > 0.01) {
        throw new Error(
          `Split payment lines total ₹${splitSum.toFixed(2)}, which does not match the sale total of ₹${params.total.toFixed(2)}. Split payment must cover the full amount — a partial amount left on the customer's account is not supported here; use Credit for that instead.`
        );
      }
    }

    // 4.5. Idempotency Guard: Check for a duplicate submission of the SAME checkout attempt.
    // See BUG-006 in docs/audit/BUG_AND_ERROR_REPORT.md: the old heuristic (storeId+userId+
    // paymentMode+total+items.length within a 10s window) could misidentify two distinct,
    // legitimate sales as duplicates whenever they happened to share a total and item count.
    // Callers that supply an `idempotencyKey` (generated client-side once per checkout attempt,
    // reused only when retrying that exact attempt) are matched exactly and unambiguously on
    // that key — no time window needed, since the key itself is the identity. Callers that don't
    // supply one (e.g. an older or external integration) fall back to the previous heuristic,
    // which is imprecise but preserves prior behavior rather than silently removing all
    // duplicate protection for them.
    let recentDuplicate: any = null;
    if (params.idempotencyKey) {
      recentDuplicate = await db.sale.findFirst({
        where: { storeId: store.id, idempotencyKey: params.idempotencyKey },
        include: { items: true, payments: true },
      });
    } else {
      recentDuplicate = await db.sale.findFirst({
        where: {
          storeId: store.id,
          userId: user.id,
          paymentMode: params.paymentMode,
          total: params.total,
          createdAt: { gte: new Date(Date.now() - 10000) },
        },
        include: { items: true },
        orderBy: { createdAt: "desc" },
      });
      if (recentDuplicate && recentDuplicate.items.length !== params.items.length) {
        recentDuplicate = null;
      }
    }

    if (recentDuplicate) {
      console.log(`[SALES ENGINE] Returning existing duplicate sale #${recentDuplicate.invoiceNumber}`);
      return {
        success: true,
        sale: {
          id: recentDuplicate.id,
          invoiceNumber: recentDuplicate.invoiceNumber,
          total: Number(recentDuplicate.total),
          roundOff: Number((recentDuplicate as any).roundOff ?? 0),
          paymentMode: recentDuplicate.paymentMode,
          payments: ((recentDuplicate as any).payments || []).length
            ? (recentDuplicate as any).payments.map((p: any) => ({ mode: p.mode, amount: Number(p.amount), referenceNo: p.referenceNo }))
            : undefined,
          status: recentDuplicate.status,
          date: recentDuplicate.createdAt,
        },
      };
    }

    // 5. Pre-Validation of Stock & Inventory for all items BEFORE writes
    for (const item of params.items) {
      if (item.unsaved) continue;
      const valRes = await validateStockAvailability(item.productId, warehouseId!, item.quantity, db);
      if (!valRes.isValid) {
        const err: any = new Error(valRes.errors.join(" "));
        err.details = valRes.details;
        throw err;
      }
    }

    // 6. Execute atomic creation inside Prisma transaction
    const executeTransaction = async (tx: any) => {
      // A. Generate Invoice Number inside transaction
      const lastSale = await tx.sale.findFirst({
        where: { storeId: store.id },
        orderBy: { createdAt: "desc" },
      });
      const lastNum = lastSale ? parseInt(lastSale.invoiceNumber.replace(/\D/g, "")) || 0 : 0;
      const invoiceNumber = `INV-${String(lastNum + 1).padStart(5, "0")}`;

      // B. Create Sale Record
      const newSale = await tx.sale.create({
        data: {
          storeId: store.id,
          invoiceNumber,
          customerId: params.customerId || null,
          customerNameFallback: params.customerNameFallback || null,
          customerPhoneFallback: params.customerPhoneFallback || null,
          customerEmailFallback: params.customerEmailFallback || null,
          paymentMode: splitPayments ? "Split" : params.paymentMode,
          subtotal: params.subtotal,
          discountAmount: params.discountAmount || 0,
          cgst: params.cgst || 0,
          sgst: params.sgst || 0,
          roundOff: params.roundOff || 0,
          total: params.total,
          idempotencyKey: params.idempotencyKey || null,
          userId: user.id,
          status: "Completed",
        },
      });

      console.log(`[SALES ENGINE] Created Sale ID: ${newSale.id}, Invoice #${invoiceNumber}`);

      await createAuditLog({
        userId: user.id,
        module: "Sales",
        action: "Sale Created",
        description: `Created POS invoice #${invoiceNumber} for amount ₹${params.total.toFixed(2)}`,
        referenceId: newSale.id,
        tx,
      });

      // B.1 Record the per-mode payment breakdown for a split sale. Each line is stored
      // verbatim (mode, amount, reference) so the GL voucher below, the receipt, and a future
      // reversal can all read back exactly what was recorded rather than recomputing it.
      if (splitPayments) {
        for (const line of splitPayments) {
          await tx.salePayment.create({
            data: {
              saleId: newSale.id,
              mode: line.mode,
              amount: Number(line.amount.toFixed(2)),
              referenceNo: line.referenceNo || null,
            },
          });
        }
      }

      // Unsaved items get their hidden record inside this transaction, so a failed sale leaves none.
      const items: SaleItemInput[] = [];
      for (const item of params.items) {
        if (!item.unsaved) {
          items.push(item);
          continue;
        }
        const record = await createUnsavedProduct(tx, {
          storeId: store.id,
          userId: user.id,
          name: item.unsaved.name,
          barcode: item.unsaved.barcode,
          price: item.sellingPrice,
          gstRate: item.unsaved.gstRate,
        });
        items.push({ ...item, productId: record.id, batchId: null });
      }

      // C. Process Inventory Stock & FEFO/FIFO Batch Allocation via InventoryEngine
      const engineResult = await InventoryEngine.processSale({
        storeId: store.id,
        warehouseId: warehouseId!,
        userId: user.id,
        items: items
          .filter((i) => !i.unsaved)
          .map((i) => ({ productId: i.productId, quantity: i.quantity, sellingPrice: i.sellingPrice })),
        referenceType: "Sale",
        referenceId: newSale.id,
        remarks: `POS Invoice #${invoiceNumber}`,
        tx,
      });

      const totalSaleCogsCost = engineResult.totalValueProcessed;

      // D. Create SaleItems per allocated batch chunk for strict referential integrity
      for (const item of items) {
        // An unsaved item has no batch to draw from: one line, as typed.
        const itemAllocations: { allocatedQuantity: number; productBatchId?: string | null }[] = item.unsaved
          ? [{ allocatedQuantity: item.quantity, productBatchId: null }]
          : engineResult.allocationsPerItem?.[item.productId] || [];
        for (const alloc of itemAllocations) {
          const ratio = alloc.allocatedQuantity / item.quantity;
          const splitSellingPrice = item.sellingPrice;
          const splitCgst = Number(((item.cgst || 0) * ratio).toFixed(2));
          const splitSgst = Number(((item.sgst || 0) * ratio).toFixed(2));
          const splitTotal = Number((item.total * ratio).toFixed(2));

          await tx.saleItem.create({
            data: {
              saleId: newSale.id,
              productId: item.productId,
              batchId: alloc.productBatchId,
              quantity: alloc.allocatedQuantity,
              sellingPrice: splitSellingPrice,
              discountPercent: item.discountPercent || 0,
              cgst: splitCgst,
              sgst: splitSgst,
              total: splitTotal,
            },
          });
        }
      }

      // E. General Ledger Double-Entry Posting
      const pMode = String(params.paymentMode);
      const debitAccountCode =
        pMode === "Credit"
          ? ACCOUNT_CODES.ACCOUNTS_RECEIVABLE
          : pMode === "Bank" || pMode === "UPI" || pMode === "Card"
          ? ACCOUNT_CODES.BANK
          : ACCOUNT_CODES.CASH;

      const gstTotal = (params.cgstTotal || params.cgst || 0) + (params.sgstTotal || params.sgst || 0);

      const glLines: any[] = [];

      if (splitPayments) {
        // Split sale: debit each mode's own account for its own amount, so a cash drawer
        // count and a bank/UPI statement each reconcile against only the portion that
        // actually moved through them — not the full sale total lumped into one account.
        const amountByAccount = new Map<string, number>();
        for (const line of splitPayments) {
          const acct =
            line.mode === "Bank" || line.mode === "UPI" || line.mode === "Card"
              ? ACCOUNT_CODES.BANK
              : ACCOUNT_CODES.CASH;
          amountByAccount.set(acct, (amountByAccount.get(acct) || 0) + line.amount);
        }
        for (const [acct, amt] of amountByAccount.entries()) {
          glLines.push({
            accountCode: acct,
            debit: Number(amt.toFixed(2)),
            credit: 0,
            description: `Debit ${acct} (split payment) for Sale #${invoiceNumber}`,
          });
        }
      } else {
        glLines.push({
          accountCode: debitAccountCode,
          debit: params.total,
          credit: 0,
          description: `Debit ${debitAccountCode} for Sale #${invoiceNumber}`,
        });
      }

      if ((params.discountAmount || 0) > 0) {
        glLines.push({
          accountCode: ACCOUNT_CODES.SALES_DISCOUNT_ALLOWED,
          debit: params.discountAmount || 0,
          credit: 0,
          description: `Debit ${ACCOUNT_CODES.SALES_DISCOUNT_ALLOWED} Sales Discount Allowed for Sale #${invoiceNumber}`,
        });
      }

      glLines.push({
        accountCode: ACCOUNT_CODES.SALES_REVENUE,
        debit: 0,
        credit: params.subtotal,
        description: `Credit ${ACCOUNT_CODES.SALES_REVENUE} Sales Revenue for Sale #${invoiceNumber}`,
      });

      if (gstTotal > 0) {
        glLines.push({
          accountCode: ACCOUNT_CODES.GST_PAYABLE,
          debit: 0,
          credit: gstTotal,
          description: `Credit ${ACCOUNT_CODES.GST_PAYABLE} GST Payable for Sale #${invoiceNumber}`,
        });
      }

      // Explicit Round Off posting (see BUG-004 in docs/audit/BUG_AND_ERROR_REPORT.md): the POS
      // charges params.total, which is subtotal - discountAmount + gstTotal rounded to a whole
      // rupee. Rather than let that small gap fall through to postVoucherTransaction's generic
      // <=0.50 auto-heal (which silently posts any leftover imbalance to Misc Expense without
      // distinguishing a deliberate rounding policy from a genuine bug), post it explicitly to a
      // dedicated Round Off account so it is visible and auditable on its own line. A positive
      // roundOff (customer was charged more than the precise sum, i.e. rounded up) is a credit;
      // a negative roundOff (rounded down) is a debit.
      const roundOffAmount = Number((params.roundOff || 0).toFixed(2));
      if (roundOffAmount > 0) {
        glLines.push({
          accountCode: ACCOUNT_CODES.ROUND_OFF,
          debit: 0,
          credit: roundOffAmount,
          description: `Credit ${ACCOUNT_CODES.ROUND_OFF} Round Off for Sale #${invoiceNumber}`,
        });
      } else if (roundOffAmount < 0) {
        glLines.push({
          accountCode: ACCOUNT_CODES.ROUND_OFF,
          debit: Math.abs(roundOffAmount),
          credit: 0,
          description: `Debit ${ACCOUNT_CODES.ROUND_OFF} Round Off for Sale #${invoiceNumber}`,
        });
      }

      // Post Revenue & Tax Voucher
      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: invoiceNumber,
        voucherType: "Sales Invoice",
        referenceType: "Sale",
        referenceId: newSale.id,
        transactionDate: new Date(),
        warehouseId: warehouseId!,
        customerId: params.customerId || undefined,
        description: `Sales Invoice #${invoiceNumber} (${splitPayments ? "Split" : params.paymentMode})`,
        lines: glLines,
        tx,
      });

      // Post COGS & Inventory Asset Voucher if cost > 0
      if (totalSaleCogsCost > 0) {
        await postVoucherTransaction({
          storeId: store.id,
          userId: user.id,
          voucherNumber: `${invoiceNumber}-COGS`,
          voucherType: "COGS Voucher",
          referenceType: "Sale COGS",
          referenceId: newSale.id,
          transactionDate: new Date(),
          warehouseId: warehouseId!,
          description: `COGS & Inventory Asset update for Sale #${invoiceNumber}`,
          lines: [
            {
              accountCode: ACCOUNT_CODES.PURCHASE_EXPENSE_COGS,
              debit: totalSaleCogsCost,
              credit: 0,
              description: `Debit ${ACCOUNT_CODES.PURCHASE_EXPENSE_COGS} COGS Expense for Sale #${invoiceNumber}`,
            },
            {
              accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
              debit: 0,
              credit: totalSaleCogsCost,
              description: `Credit ${ACCOUNT_CODES.INVENTORY_ASSET} Inventory Asset for Sale #${invoiceNumber}`,
            },
          ],
          tx,
        });
      }

      // F. Customer Receivable & Customer Ledger for Credit Sales
      if (params.paymentMode === "Credit" && params.customerId) {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + 30);

        await tx.customerReceivable.create({
          data: {
            storeId: store.id,
            customerId: params.customerId,
            invoiceId: newSale.id,
            invoiceNumber,
            invoiceDate: new Date(),
            dueDate,
            creditTerms: "30 Days",
            invoiceAmount: params.total,
            amountPaid: 0,
            amountOutstanding: params.total,
            status: "Open",
          },
        });

        await tx.customer.update({
          where: { id: params.customerId },
          data: { outstandingCredit: { increment: params.total } },
        });

        const custRec = await tx.customer.findUnique({ where: { id: params.customerId } });

        await tx.customerLedger.create({
          data: {
            customerId: params.customerId,
            referenceType: "Invoice",
            referenceNo: invoiceNumber,
            description: `Credit sale - ${invoiceNumber}`,
            debit: params.total,
            credit: 0,
            balance: Number(custRec?.outstandingCredit || 0),
          },
        });

        await createAuditLog({
          userId: user.id,
          module: "Accounts Receivable",
          action: "Customer Receivable Created",
          description: `Created customer receivable of ₹${params.total.toFixed(2)} for invoice #${invoiceNumber}`,
          referenceId: newSale.id,
          tx,
        });
      }

      console.log(`[SALES ENGINE COMPLETED SUCCESSFULLY] Invoice #${invoiceNumber}`);

      return {
        success: true,
        sale: {
          id: newSale.id,
          invoiceNumber: newSale.invoiceNumber,
          total: Number(newSale.total),
          roundOff: Number((newSale as any).roundOff ?? 0),
          paymentMode: newSale.paymentMode,
          payments: splitPayments
            ? splitPayments.map((p) => ({ mode: p.mode, amount: Number(p.amount.toFixed(2)), referenceNo: p.referenceNo || null }))
            : undefined,
          status: newSale.status,
          date: newSale.createdAt,
        },
      };
    };

    if (params.tx) {
      return executeTransaction(params.tx);
    } else {
      return prisma.$transaction(executeTransaction);
    }
  }

  /**
   * Fully reverse a previously completed Sale: restores the exact InventoryBatch each
   * SaleItem was drawn from, posts a GL voucher that mirrors createSale's Revenue/Tax voucher
   * with debits and credits flipped, reverses the COGS/Inventory Asset voucher (if one was
   * posted) using the amount actually recorded on the ledger rather than a recomputed cost (a
   * batch's unitCost can change between the sale and the reversal), and — for Credit sales —
   * rolls back the customer's outstandingCredit/CustomerLedger and closes the CustomerReceivable.
   *
   * This closes BUG-002 in docs/audit/BUG_AND_ERROR_REPORT.md: PUT /api/sales/[id] used to move
   * a sale straight to Void/Cancelled/Refunded/Returned with a bare status write and no reversal
   * at all, silently leaving stock short, GL permanently overstating revenue, and (for credit
   * sales) the customer's outstanding balance wrong.
   *
   * Caller is responsible for only invoking this on a transition INTO a terminal status FROM a
   * non-terminal one (see isSaleTerminalStatus in ./saleStatus) — this method does not itself
   * guard against being called twice on the same sale, since the only caller (the sales route)
   * already blocks further status changes once a sale is terminal.
   *
   * Known limitation (disclosed, not fixed here): if the sale already had one or more Sales
   * Returns posted against it (via SalesReturnEngine) before being cancelled through this path,
   * this reversal still rolls back the FULL original sale amounts, which would double-reverse
   * the portion already handled by those returns. Mixing partial returns with a full sale
   * cancellation on the same invoice is out of scope for BUG-002 and is not handled.
   */
  static async reverseSale(saleId: string, userId: string, tx: any): Promise<void> {
    const db = tx ?? prisma;

    const sale = await db.sale.findUnique({
      where: { id: saleId },
      include: { items: true, payments: true },
    });

    if (!sale) {
      throw new Error(`Sale "${saleId}" not found.`);
    }

    // A. Reverse stock — restore each SaleItem's exact originating batch.
    await InventoryEngine.reverseSaleItems({
      userId,
      items: sale.items.map((i: any) => ({ productId: i.productId, batchId: i.batchId, quantity: i.quantity })),
      referenceId: sale.id,
      remarks: `Reversal of Sale #${sale.invoiceNumber}`,
      tx: db,
    });

    // B. Reverse the Revenue/Tax voucher createSale posted (mirror image: every debit becomes
    // a credit and vice versa). All amounts come straight from the Sale record itself, which is
    // exactly what was used to build the original voucher — no recomputation needed.
    const pMode = String(sale.paymentMode);
    const debitAccountCode =
      pMode === "Credit"
        ? ACCOUNT_CODES.ACCOUNTS_RECEIVABLE
        : pMode === "Bank" || pMode === "UPI" || pMode === "Card"
        ? ACCOUNT_CODES.BANK
        : ACCOUNT_CODES.CASH;

    const subtotalNum = Number(sale.subtotal);
    const discountNum = Number(sale.discountAmount || 0);
    const gstTotal = Number(sale.cgst || 0) + Number(sale.sgst || 0);
    const totalNum = Number(sale.total);
    const roundOffNum = Number((sale as any).roundOff || 0);

    const reversalLines: any[] = [
      {
        accountCode: ACCOUNT_CODES.SALES_REVENUE,
        debit: subtotalNum,
        credit: 0,
        description: `Reversal of Sales Revenue - Sale #${sale.invoiceNumber}`,
      },
    ];

    if (gstTotal > 0) {
      reversalLines.push({
        accountCode: ACCOUNT_CODES.GST_PAYABLE,
        debit: gstTotal,
        credit: 0,
        description: `Reversal of GST Payable - Sale #${sale.invoiceNumber}`,
      });
    }

    if (discountNum > 0) {
      reversalLines.push({
        accountCode: ACCOUNT_CODES.SALES_DISCOUNT_ALLOWED,
        debit: 0,
        credit: discountNum,
        description: `Reversal of Sales Discount Allowed - Sale #${sale.invoiceNumber}`,
      });
    }

    if (roundOffNum > 0) {
      reversalLines.push({
        accountCode: ACCOUNT_CODES.ROUND_OFF,
        debit: roundOffNum,
        credit: 0,
        description: `Reversal of Round Off - Sale #${sale.invoiceNumber}`,
      });
    } else if (roundOffNum < 0) {
      reversalLines.push({
        accountCode: ACCOUNT_CODES.ROUND_OFF,
        debit: 0,
        credit: Math.abs(roundOffNum),
        description: `Reversal of Round Off - Sale #${sale.invoiceNumber}`,
      });
    }

    // For a split sale, reverse each per-mode debit line that was actually posted (read back
    // from the stored SalePayment rows, not recomputed) rather than crediting one account for
    // the whole total — mirrors the forward split posting in createSale exactly.
    const salePayments = (sale as any).payments as { mode: string; amount: any }[] | undefined;
    if (salePayments && salePayments.length > 0) {
      const amountByAccount = new Map<string, number>();
      for (const line of salePayments) {
        const acct =
          line.mode === "Bank" || line.mode === "UPI" || line.mode === "Card"
            ? ACCOUNT_CODES.BANK
            : ACCOUNT_CODES.CASH;
        amountByAccount.set(acct, (amountByAccount.get(acct) || 0) + Number(line.amount));
      }
      for (const [acct, amt] of amountByAccount.entries()) {
        reversalLines.push({
          accountCode: acct,
          debit: 0,
          credit: Number(amt.toFixed(2)),
          description: `Reversal of ${acct} (split payment) - Sale #${sale.invoiceNumber}`,
        });
      }
    } else {
      reversalLines.push({
        accountCode: debitAccountCode,
        debit: 0,
        credit: totalNum,
        description: `Reversal of ${debitAccountCode} - Sale #${sale.invoiceNumber}`,
      });
    }

    await postVoucherTransaction({
      storeId: sale.storeId,
      userId,
      voucherNumber: `REV-${sale.invoiceNumber}`,
      voucherType: "Sale Reversal",
      referenceType: "Sale",
      referenceId: sale.id,
      transactionDate: new Date(),
      customerId: sale.customerId || undefined,
      description: `Reversal of Sale #${sale.invoiceNumber}`,
      lines: reversalLines,
      tx: db,
    });

    // C. Reverse the COGS/Inventory Asset voucher, if one was posted — using the EXACT amount
    // recorded on the ledger at sale time (not recomputed from today's batch unitCost, which
    // may have since changed).
    const cogsEntries = await db.ledgerEntry.findMany({
      where: {
        storeId: sale.storeId,
        referenceType: "Sale COGS",
        referenceId: sale.id,
        voucherNumber: `${sale.invoiceNumber}-COGS`,
        status: "Posted",
      },
    });

    const originalCogsAmount = cogsEntries
      .filter((e: any) => e.accountCode === ACCOUNT_CODES.PURCHASE_EXPENSE_COGS)
      .reduce((sum: number, e: any) => sum + Number(e.debit), 0);

    if (originalCogsAmount > 0.004) {
      const roundedCogs = Number(originalCogsAmount.toFixed(2));
      await postVoucherTransaction({
        storeId: sale.storeId,
        userId,
        voucherNumber: `REV-${sale.invoiceNumber}-COGS`,
        voucherType: "COGS Voucher Reversal",
        referenceType: "Sale COGS",
        referenceId: sale.id,
        transactionDate: new Date(),
        description: `Reversal of COGS & Inventory Asset update for Sale #${sale.invoiceNumber}`,
        lines: [
          {
            accountCode: ACCOUNT_CODES.INVENTORY_ASSET,
            debit: roundedCogs,
            credit: 0,
            description: `Reversal of Inventory Asset credit - Sale #${sale.invoiceNumber}`,
          },
          {
            accountCode: ACCOUNT_CODES.PURCHASE_EXPENSE_COGS,
            debit: 0,
            credit: roundedCogs,
            description: `Reversal of COGS Expense - Sale #${sale.invoiceNumber}`,
          },
        ],
        tx: db,
      });
    }

    // D. Reverse Customer Receivable / Ledger / outstandingCredit, for credit sales.
    if (sale.paymentMode === "Credit" && sale.customerId) {
      const customer = await db.customer.findUnique({ where: { id: sale.customerId } });
      if (customer) {
        const currentOutstanding = Number(customer.outstandingCredit || 0);
        const newOutstanding = Math.max(0, currentOutstanding - totalNum);

        await db.customer.update({
          where: { id: customer.id },
          data: { outstandingCredit: newOutstanding },
        });

        await db.customerLedger.create({
          data: {
            customerId: customer.id,
            referenceType: "Sale Cancellation",
            referenceNo: sale.invoiceNumber,
            description: `Reversal of Sale #${sale.invoiceNumber}`,
            debit: 0,
            credit: totalNum,
            balance: newOutstanding,
          },
        });

        const receivable = await db.customerReceivable.findFirst({
          where: { invoiceId: sale.id, customerId: sale.customerId },
        });

        if (receivable) {
          await db.customerReceivable.update({
            where: { id: receivable.id },
            data: { amountOutstanding: 0, status: "Cancelled" },
          });
        }
      }
    }

    await createAuditLog({
      userId,
      module: "Sales",
      action: "Sale Reversed",
      description: `Reversed stock, GL and ledger effects of Sale #${sale.invoiceNumber}`,
      referenceId: sale.id,
      tx: db,
    });
  }
}
