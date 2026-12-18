import { prisma } from "@/lib/prisma";
import { syncInventory } from "@/lib/inventorySync";
import { recordStockMovement } from "@/lib/inventory/StockMovementEngine";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { ACCOUNT_CODES } from "@/lib/accountingConstants";
import { createAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PRItem {
  productId: string;
  quantity: number;
  expectedCost?: number;
  unit?: string;
  taxPercent?: number;
  requiredDate?: string;
  notes?: string;
}

export interface CreatePRParams {
  storeId: string;
  userId: string;
  warehouseId: string;
  supplierId?: string;
  department?: string;
  priority?: string;
  remarks?: string;
  items: PRItem[];
}

export interface POItem {
  productId: string;
  quantity: number;
  purchasePrice: number;
  gstRate?: number;
  discountPercent?: number;
}

export interface CreatePOParams {
  storeId: string;
  userId: string;
  supplierId: string;
  warehouseId: string;
  status?: string;
  orderDate?: string;
  expectedDeliveryDate?: string;
  currency?: string;
  terms?: string;
  discountAmount?: number;
  cgst?: number;
  sgst?: number;
  shippingCharge?: number;
  remarks?: string;
  purchaseRequestId?: string;
  items: POItem[];
}

export interface GRNItemInput {
  productId: string;
  purchaseItemId?: string;
  orderedQty: number;
  receivedQty: number;
  acceptedQty?: number;
  rejectedQty?: number;
  damagedQty?: number;
  purchasePrice: number;
  sellingPrice?: number;
  batchNumber?: string;
  expiryDate?: string;
  manufacturingDate?: string;
  gstRate?: number;
  remarks?: string;
}

export interface CreateGRNParams {
  storeId: string;
  userId: string;
  supplierId: string;
  warehouseId: string;
  purchaseOrderId?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  vehicleNumber?: string;
  transporterName?: string;
  freightCharges?: number;
  otherCharges?: number;
  items: GRNItemInput[];
  remarks?: string;
}

export interface SupplierInvoiceItem {
  productId: string;
  quantity: number;
  purchasePrice: number;
  gstRate?: number;
  discountPercent?: number;
}

export interface CreateSupplierInvoiceParams {
  storeId: string;
  userId: string;
  supplierId: string;
  purchaseOrderId?: string;
  grnId?: string;
  dueDate?: string;
  discountAmount?: number;
  cgst?: number;
  sgst?: number;
  remarks?: string;
  items: SupplierInvoiceItem[];
}

export interface PurchaseReturnItem {
  productId: string;
  batchId?: string;
  quantity: number;
  purchasePrice: number;
  gstRate?: number;
  reason?: string;
}

export interface CreatePurchaseReturnParams {
  storeId: string;
  userId: string;
  supplierId: string;
  warehouseId: string;
  purchaseOrderId?: string;
  reason: string;
  remarks?: string;
  items: PurchaseReturnItem[];
}

// ─── PurchaseEngine ──────────────────────────────────────────────────────────

export class PurchaseEngine {

  // ─── Module 1: Purchase Request ───────────────────────────────────────────

  // ─── Module 1: Purchase Request ───────────────────────────────────────────

  static async createPurchaseRequest(params: CreatePRParams) {
    if (!params.items || params.items.length === 0) {
      throw new Error("Purchase Request must contain at least one product item.");
    }

    const productIdsSeen = new Set<string>();
    for (const item of params.items) {
      if (!item.productId || !item.productId.trim()) {
        throw new Error("Invalid product specified in requisition line item.");
      }
      if (productIdsSeen.has(item.productId)) {
        throw new Error("Duplicate product found in requisition item list.");
      }
      productIdsSeen.add(item.productId);

      if (item.quantity <= 0) {
        throw new Error("Requested item quantity must be greater than 0.");
      }
    }

    return prisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: params.storeId } });
      if (!store) throw new Error(`Store "${params.storeId}" not found.`);

      const warehouse = await tx.warehouse.findFirst({ where: { id: params.warehouseId, storeId: params.storeId } });
      if (!warehouse) throw new Error(`Warehouse "${params.warehouseId}" not found.`);

      if (params.supplierId) {
        const supplier = await tx.supplier.findFirst({ where: { id: params.supplierId, storeId: params.storeId } });
        if (!supplier) throw new Error(`Supplier "${params.supplierId}" not found.`);
      }

      const lastPR = await tx.purchaseRequest.findFirst({ where: { storeId: params.storeId }, orderBy: { createdAt: "desc" } });
      const lastNum = lastPR ? parseInt(lastPR.prNumber.replace(/\D/g, ""), 10) || 0 : 0;
      const prNumber = `PR-${String(lastNum + 1).padStart(6, "0")}`;

      const pr = await tx.purchaseRequest.create({
        data: {
          prNumber,
          storeId: params.storeId,
          supplierId: params.supplierId || null,
          warehouseId: params.warehouseId,
          requestedById: params.userId,
          department: params.department || null,
          priority: params.priority || "Normal",
          remarks: params.remarks || null,
          status: "Draft",
        },
      });

      for (const item of params.items) {
        await tx.purchaseRequestItem.create({
          data: {
            purchaseRequestId: pr.id,
            productId: item.productId,
            quantity: item.quantity,
            expectedCost: item.expectedCost || 0,
            unit: item.unit || null,
            taxPercent: item.taxPercent || 0,
            requiredDate: item.requiredDate ? new Date(item.requiredDate) : null,
            notes: item.notes || null,
          },
        });
      }

      await tx.pRApprovalHistory.create({
        data: { purchaseRequestId: pr.id, userId: params.userId, action: "Created", comments: `Created PR #${prNumber}` },
      });

      await createAuditLog({ userId: params.userId, module: "Purchase Request", action: "Created", description: `PR #${prNumber} created`, referenceId: pr.id, tx });

      if (params.priority === "Urgent") {
        console.log(`[PR ENGINE] Notification: Urgent Purchase Requisition #${prNumber} created by user.`);
      }

      return pr;
    });
  }

  static async updatePurchaseRequest(prId: string, params: Partial<CreatePRParams>) {
    if (params.items) {
      if (params.items.length === 0) throw new Error("Purchase Request must contain at least one product item.");
      const productIdsSeen = new Set<string>();
      for (const item of params.items) {
        if (!item.productId) throw new Error("Invalid product specified.");
        if (productIdsSeen.has(item.productId)) throw new Error("Duplicate product found in item list.");
        productIdsSeen.add(item.productId);
        if (item.quantity <= 0) throw new Error("Requested quantity must be greater than 0.");
      }
    }

    return prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.findUnique({ where: { id: prId } });
      if (!pr) throw new Error("Purchase Request not found.");
      if (pr.status !== "Draft" && pr.status !== "Submitted") {
        throw new Error(`Cannot modify Purchase Request in status "${pr.status}".`);
      }

      const updated = await tx.purchaseRequest.update({
        where: { id: prId },
        data: {
          warehouseId: params.warehouseId || pr.warehouseId,
          supplierId: params.supplierId !== undefined ? params.supplierId : pr.supplierId,
          department: params.department !== undefined ? params.department : pr.department,
          priority: params.priority || pr.priority,
          remarks: params.remarks !== undefined ? params.remarks : pr.remarks,
        },
      });

      if (params.items) {
        await tx.purchaseRequestItem.deleteMany({ where: { purchaseRequestId: prId } });
        for (const item of params.items) {
          await tx.purchaseRequestItem.create({
            data: {
              purchaseRequestId: prId,
              productId: item.productId,
              quantity: item.quantity,
              expectedCost: item.expectedCost || 0,
              unit: item.unit || null,
              taxPercent: item.taxPercent || 0,
              requiredDate: item.requiredDate ? new Date(item.requiredDate) : null,
              notes: item.notes || null,
            },
          });
        }
      }

      await tx.pRApprovalHistory.create({
        data: { purchaseRequestId: prId, userId: params.userId || pr.requestedById, action: "Updated", comments: "Updated requisition details" },
      });

      await createAuditLog({ userId: params.userId || pr.requestedById, module: "Purchase Request", action: "Updated", description: `PR #${pr.prNumber} updated`, referenceId: prId, tx });
      return updated;
    });
  }

  static async submitPurchaseRequest(prId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.findUnique({ where: { id: prId } });
      if (!pr) throw new Error("Purchase Request not found.");
      if (pr.status !== "Draft") throw new Error(`Cannot submit PR with status "${pr.status}".`);

      const updated = await tx.purchaseRequest.update({ where: { id: prId }, data: { status: "Pending Approval" } });
      await tx.pRApprovalHistory.create({ data: { purchaseRequestId: prId, userId, action: "Submitted", comments: "Submitted for approval" } });
      await createAuditLog({ userId, module: "Purchase Request", action: "Submitted", description: `PR #${pr.prNumber} submitted for approval`, referenceId: prId, tx });
      return updated;
    });
  }

  static async approvePurchaseRequest(prId: string, userId: string, comments?: string) {
    return prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.findUnique({ where: { id: prId } });
      if (!pr) throw new Error("Purchase Request not found.");

      const updated = await tx.purchaseRequest.update({ where: { id: prId }, data: { status: "Approved" } });
      await tx.pRApprovalHistory.create({ data: { purchaseRequestId: prId, userId, action: "Approved", comments: comments || "Approved" } });
      await createAuditLog({ userId, module: "Purchase Request", action: "Approved", description: `PR #${pr.prNumber} approved`, referenceId: prId, tx });
      return updated;
    });
  }

  static async rejectPurchaseRequest(prId: string, userId: string, comments?: string) {
    return prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.findUnique({ where: { id: prId } });
      if (!pr) throw new Error("Purchase Request not found.");

      const updated = await tx.purchaseRequest.update({ where: { id: prId }, data: { status: "Rejected" } });
      await tx.pRApprovalHistory.create({ data: { purchaseRequestId: prId, userId, action: "Rejected", comments: comments || null } });
      await createAuditLog({ userId, module: "Purchase Request", action: "Rejected", description: `PR #${pr.prNumber} rejected`, referenceId: prId, tx });
      return updated;
    });
  }

  static async cancelPurchaseRequest(prId: string, userId: string, comments?: string) {
    return prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.findUnique({ where: { id: prId } });
      if (!pr) throw new Error("Purchase Request not found.");

      const updated = await tx.purchaseRequest.update({ where: { id: prId }, data: { status: "Cancelled" } });
      await tx.pRApprovalHistory.create({ data: { purchaseRequestId: prId, userId, action: "Cancelled", comments: comments || null } });
      await createAuditLog({ userId, module: "Purchase Request", action: "Cancelled", description: `PR #${pr.prNumber} cancelled`, referenceId: prId, tx });
      return updated;
    });
  }

  // Aliases for PR workflow
  static submitPR = PurchaseEngine.submitPurchaseRequest;
  static approvePR = PurchaseEngine.approvePurchaseRequest;
  static rejectPR = PurchaseEngine.rejectPurchaseRequest;
  static cancelPR = PurchaseEngine.cancelPurchaseRequest;

  // ─── Module 2: Purchase Order ─────────────────────────────────────────────

  static async createPurchaseOrder(params: CreatePOParams) {
    console.log("[PurchaseEngine.createPurchaseOrder] Incoming Params:", {
      storeId: params.storeId,
      userId: params.userId,
      supplierId: params.supplierId,
      warehouseId: params.warehouseId,
      status: params.status,
      itemsCount: params.items?.length,
    });

    if (!params.storeId) throw new Error("Store ID is mandatory for Purchase Order.");
    if (!params.userId) throw new Error("User ID is mandatory for Purchase Order.");
    if (!params.supplierId) throw new Error("Supplier is mandatory for Purchase Order.");
    if (!params.warehouseId) throw new Error("Warehouse is mandatory for Purchase Order.");
    if (!params.items || params.items.length === 0) throw new Error("Purchase Order must contain at least one item.");

    const productIdsSeen = new Set<string>();
    for (const item of params.items) {
      if (!item.productId) throw new Error("Invalid product in Purchase Order item list.");
      if (productIdsSeen.has(item.productId)) throw new Error("Duplicate product found in Purchase Order item list.");
      productIdsSeen.add(item.productId);
      if (item.quantity <= 0) throw new Error("Ordered quantity must be greater than zero.");
      if (item.purchasePrice < 0) throw new Error("Purchase price cannot be negative.");
    }

    return prisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: params.storeId } });
      if (!store) throw new Error(`Store with ID "${params.storeId}" not found.`);

      const user = await tx.user.findUnique({ where: { id: params.userId } });
      if (!user) throw new Error(`User with ID "${params.userId}" not found.`);

      const supplier = await tx.supplier.findUnique({ where: { id: params.supplierId } });
      if (!supplier) throw new Error("Supplier not found.");

      const warehouse = await tx.warehouse.findUnique({ where: { id: params.warehouseId } });
      if (!warehouse) throw new Error("Warehouse not found.");

      // Verify each product exists and belongs to the store
      for (const item of params.items) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) throw new Error(`Product with ID "${item.productId}" not found.`);
        if (product.storeId !== params.storeId) {
          throw new Error(`Product "${product.name}" does not belong to the current store.`);
        }
      }

      // Check linked PR if provided
      if (params.purchaseRequestId) {
        const pr = await tx.purchaseRequest.findUnique({ where: { id: params.purchaseRequestId } });
        if (!pr) throw new Error("Linked Purchase Requisition not found.");
        if (pr.status !== "Approved") {
          throw new Error(`Only Approved Purchase Requisitions can generate a Purchase Order. PR #${pr.prNumber} status is "${pr.status}".`);
        }
        if (pr.convertedPoId) {
          throw new Error(`Purchase Requisition #${pr.prNumber} has already been converted to PO.`);
        }
      }

      // Generate unique sequential PO number: PO-000001, PO-000002...
      const lastPO = await tx.purchaseOrder.findFirst({
        where: { storeId: params.storeId },
        orderBy: { createdAt: "desc" },
      });
      const lastNum = lastPO ? parseInt(lastPO.poNumber.replace(/\D/g, ""), 10) || 0 : 0;
      let poNumber = `PO-${String(lastNum + 1).padStart(6, "0")}`;

      // Check collision
      const existingPO = await tx.purchaseOrder.findUnique({ where: { poNumber } });
      if (existingPO) {
        const poCount = await tx.purchaseOrder.count({ where: { storeId: params.storeId } });
        poNumber = `PO-${String(poCount + 1001).padStart(6, "0")}`;
      }

      // Calculate totals
      let subtotal = 0;
      let totalDiscount = params.discountAmount || 0;
      let totalCgst = params.cgst || 0;
      let totalSgst = params.sgst || 0;
      let totalIgst = 0;

      for (const item of params.items) {
        const lineGross = item.quantity * item.purchasePrice;
        const lineDisc = item.discountPercent ? (lineGross * item.discountPercent) / 100 : 0;
        
        subtotal += lineGross;
        totalDiscount += lineDisc;
        // Basic tax logic placeholder
        const taxRate = item.gstRate || 0;
        const taxable = lineGross - lineDisc;
        totalCgst += (taxable * (taxRate / 2)) / 100;
        totalSgst += (taxable * (taxRate / 2)) / 100;
      }

      const freight = params.shippingCharge || 0;
      const taxableAmount = Math.max(0, subtotal - totalDiscount);
      const totalAmount = taxableAmount + totalCgst + totalSgst + freight;
      const poStatus = params.status || "Draft";

      const po = await tx.purchaseOrder.create({
        data: {
          poNumber,
          storeId: params.storeId,
          supplierId: params.supplierId,
          warehouseId: params.warehouseId,
          purchaseRequestId: params.purchaseRequestId || null,
          orderDate: params.orderDate ? new Date(params.orderDate) : new Date(),
          expectedDeliveryDate: params.expectedDeliveryDate ? new Date(params.expectedDeliveryDate) : null,
          paymentTerms: params.terms || "Net 30",
          freightCharges: freight,
          subtotal,
          discountAmount: totalDiscount,
          taxableAmount,
          cgst: totalCgst,
          sgst: totalSgst,
          igst: totalIgst,
          total: totalAmount,
          currency: params.currency || "INR",
          status: poStatus,
          notes: params.remarks || null,
          createdById: params.userId,
        },
      });

      for (const item of params.items) {
        const lineGross = item.quantity * item.purchasePrice;
        const lineDisc = item.discountPercent ? (lineGross * item.discountPercent) / 100 : 0;
        const lineNet = lineGross - lineDisc + ((lineGross - lineDisc) * (item.gstRate || 0)) / 100;

        await tx.purchaseItem.create({
          data: {
            purchaseOrderId: po.id,
            productId: item.productId,
            quantity: item.quantity,
            receivedQuantity: 0,
            purchasePrice: item.purchasePrice,
            discountPercent: item.discountPercent || 0,
            gstRate: item.gstRate || 0,
            total: lineNet,
          },
        });
      }

      // Record PO Approval History
      const approvalAction = poStatus === "Pending Approval" || poStatus === "Submitted" ? "Submitted for Approval" : "Created";
      const approvalComments = poStatus === "Pending Approval" || poStatus === "Submitted"
        ? "Submitted PO for manager approval"
        : `Created PO #${poNumber}`;

      await tx.pOApprovalHistory.create({
        data: { purchaseOrderId: po.id, userId: params.userId, action: approvalAction, comments: approvalComments },
      });

      // Update linked PR if applicable
      if (params.purchaseRequestId) {
        await tx.purchaseRequest.update({
          where: { id: params.purchaseRequestId },
          data: { status: "Converted to PO", convertedPoId: po.id },
        });
      }

      await createAuditLog({
        userId: params.userId,
        module: "Purchase Order",
        action: "Created",
        description: `PO #${poNumber} created for ₹${totalAmount.toFixed(2)}`,
        referenceId: po.id,
        tx,
      });

      return po;
    });
  }

  static async createPOFromPR(prId: string, userId: string) {
    return prisma.$transaction(async (tx) => {
      const pr = await tx.purchaseRequest.findUnique({
        where: { id: prId },
        include: {
          items: { include: { product: true } },
          warehouse: true,
          supplier: true,
        },
      });

      if (!pr) throw new Error("Purchase Requisition not found.");
      if (pr.status !== "Approved") {
        throw new Error(`Only Approved Purchase Requisitions can generate a Purchase Order. Current status: "${pr.status}".`);
      }
      if (pr.convertedPoId) {
        throw new Error(`Purchase Requisition #${pr.prNumber} has already been converted to PO.`);
      }

      if (!pr.supplierId) {
        throw new Error(`Purchase Requisition #${pr.prNumber} does not specify a Supplier. Please assign a Supplier when creating PO.`);
      }

      const poItems: POItem[] = pr.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        purchasePrice: Number(item.expectedCost || item.product?.purchasePrice || 0),
        gstRate: Number(item.taxPercent || item.product?.gstRate || item.product?.taxPercentage || 0),
        discountPercent: 0,
      }));

      // Call internal create PO within transaction
      const lastPO = await tx.purchaseOrder.findFirst({
        where: { storeId: pr.storeId },
        orderBy: { createdAt: "desc" },
      });
      const lastNum = lastPO ? parseInt(lastPO.poNumber.replace(/\D/g, ""), 10) || 0 : 0;
      const poNumber = `PO-${String(lastNum + 1).padStart(6, "0")}`;

      let subtotal = 0;
      for (const item of poItems) {
        subtotal += item.quantity * item.purchasePrice;
      }

      const po = await tx.purchaseOrder.create({
        data: {
          poNumber,
          storeId: pr.storeId,
          supplierId: pr.supplierId,
          warehouseId: pr.warehouseId,
          purchaseRequestId: pr.id,
          expectedDeliveryDate: pr.requestDate || null,
          paymentTerms: "Net 30",
          subtotal,
          total: subtotal,
          status: "Draft",
          notes: pr.remarks ? `Generated from PR #${pr.prNumber}: ${pr.remarks}` : `Generated from PR #${pr.prNumber}`,
          createdById: userId,
        },
      });

      for (const item of poItems) {
        await tx.purchaseItem.create({
          data: {
            purchaseOrderId: po.id,
            productId: item.productId,
            quantity: item.quantity,
            receivedQuantity: 0,
            purchasePrice: item.purchasePrice,
            gstRate: item.gstRate || 0,
            total: item.quantity * item.purchasePrice,
          },
        });
      }

      await tx.purchaseRequest.update({
        where: { id: pr.id },
        data: { status: "Converted to PO", convertedPoId: po.id },
      });

      await tx.pOApprovalHistory.create({
        data: { purchaseOrderId: po.id, userId, action: "Generated from PR", comments: `Generated from Approved PR #${pr.prNumber}` },
      });

      await createAuditLog({
        userId,
        module: "Purchase Order",
        action: "Created",
        description: `PO #${poNumber} generated from Approved PR #${pr.prNumber}`,
        referenceId: po.id,
        tx,
      });

      return po;
    });
  }

  static async updatePurchaseOrder(poId: string, params: Partial<CreatePOParams>) {
    if (params.items) {
      if (params.items.length === 0) throw new Error("Purchase Order must contain at least one product item.");
      const productIdsSeen = new Set<string>();
      for (const item of params.items) {
        if (!item.productId) throw new Error("Invalid product specified.");
        if (productIdsSeen.has(item.productId)) throw new Error("Duplicate product found in PO items.");
        productIdsSeen.add(item.productId);
        if (item.quantity <= 0) throw new Error("Ordered quantity must be greater than 0.");
      }
    }

    return prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({ where: { id: poId } });
      if (!po) throw new Error("Purchase Order not found.");
      if (po.status !== "Draft" && po.status !== "Pending Approval") {
        throw new Error(`Cannot modify Purchase Order in status "${po.status}".`);
      }

      let subtotal = Number(po.subtotal);
      let totalAmount = Number(po.total);
      let totalDiscount = Number(po.discountAmount);
      let totalCgst = Number(po.cgst);
      let totalSgst = Number(po.sgst);

      if (params.items) {
        subtotal = 0;
        totalDiscount = params.discountAmount || 0;
        totalCgst = params.cgst || 0;
        totalSgst = params.sgst || 0;

        await tx.purchaseItem.deleteMany({ where: { purchaseOrderId: poId } });

        for (const item of params.items) {
          const lineGross = item.quantity * item.purchasePrice;
          const lineDisc = item.discountPercent ? (lineGross * item.discountPercent) / 100 : 0;
          const lineNet = lineGross - lineDisc + ((lineGross - lineDisc) * (item.gstRate || 0)) / 100;

          subtotal += lineGross;
          totalDiscount += lineDisc;

          await tx.purchaseItem.create({
            data: {
              purchaseOrderId: poId,
              productId: item.productId,
              quantity: item.quantity,
              receivedQuantity: 0,
              purchasePrice: item.purchasePrice,
              discountPercent: item.discountPercent || 0,
              gstRate: item.gstRate || 0,
              total: lineNet,
            },
          });
        }

        const freight = params.shippingCharge || Number(po.freightCharges) || 0;
        const taxable = Math.max(0, subtotal - totalDiscount);
        totalAmount = taxable + totalCgst + totalSgst + freight;
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          supplierId: params.supplierId || po.supplierId,
          warehouseId: params.warehouseId || po.warehouseId,
          expectedDeliveryDate: params.expectedDeliveryDate ? new Date(params.expectedDeliveryDate) : po.expectedDeliveryDate,
          paymentTerms: params.terms || po.paymentTerms,
          subtotal,
          discountAmount: totalDiscount,
          cgst: totalCgst,
          sgst: totalSgst,
          total: totalAmount,
          notes: params.remarks !== undefined ? params.remarks : po.notes,
        },
      });

      await tx.pOApprovalHistory.create({
        data: { purchaseOrderId: poId, userId: params.userId || "system", action: "Updated", comments: "Updated order details" },
      });

      await createAuditLog({
        userId: params.userId || "system",
        module: "Purchase Order",
        action: "Updated",
        description: `PO #${po.poNumber} updated`,
        referenceId: poId,
        tx,
      });

      return updated;
    });
  }

  static async approvePO(poId: string, userId: string, comments?: string) {
    return prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({ where: { id: poId } });
      if (!po) throw new Error("Purchase Order not found.");
      if (po.status !== "Draft" && po.status !== "Pending Approval") {
        throw new Error(`Cannot approve PO in status "${po.status}".`);
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          status: "Approved",
          approvedById: userId,
          approvedAt: new Date(),
        },
      });

      await tx.pOApprovalHistory.create({
        data: { purchaseOrderId: poId, userId, action: "Approved", comments: comments || "Approved PO" },
      });

      await createAuditLog({
        userId,
        module: "Purchase Order",
        action: "Approved",
        description: `PO #${po.poNumber} approved`,
        referenceId: poId,
        tx,
      });

      return updated;
    });
  }

  static async sendPO(poId: string, userId: string, comments?: string) {
    return prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({ where: { id: poId } });
      if (!po) throw new Error("Purchase Order not found.");
      if (po.status !== "Approved") {
        throw new Error(`Only Approved POs can be sent to supplier. Current status is "${po.status}".`);
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: { status: "Sent" },
      });

      await tx.pOApprovalHistory.create({
        data: { purchaseOrderId: poId, userId, action: "Sent", comments: comments || "Sent to supplier" },
      });

      await createAuditLog({
        userId,
        module: "Purchase Order",
        action: "Sent",
        description: `PO #${po.poNumber} sent to supplier`,
        referenceId: poId,
        tx,
      });

      return updated;
    });
  }

  static async cancelPO(poId: string, userId: string, comments?: string) {
    return prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({ where: { id: poId } });
      if (!po) throw new Error("Purchase Order not found.");
      if (po.status === "Completed" || po.status === "Closed") {
        throw new Error(`Cannot cancel a Completed Purchase Order.`);
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: { status: "Cancelled" },
      });

      await tx.pOApprovalHistory.create({
        data: { purchaseOrderId: poId, userId, action: "Cancelled", comments: comments || null },
      });

      await createAuditLog({
        userId,
        module: "Purchase Order",
        action: "Cancelled",
        description: `PO #${po.poNumber} cancelled`,
        referenceId: poId,
        tx,
      });

      return updated;
    });
  }

  // ─── Module 3: GRN – Goods Receipt Note ──────────────────────────────────

  static async createGRN(params: CreateGRNParams) {
    if (!params.warehouseId) throw new Error("Warehouse is mandatory for Goods Receipt Note.");
    if (!params.supplierId) throw new Error("Supplier is mandatory for Goods Receipt Note.");
    if (!params.items || params.items.length === 0) throw new Error("Goods Receipt Note must contain at least one item.");

    for (const item of params.items) {
      if (!item.productId) throw new Error("Invalid product in GRN item list.");
      const intake = (item as any).intakeQty !== undefined ? Number((item as any).intakeQty) : Number(item.receivedQty || 0);
      const rec = item.receivedQty !== undefined && Number(item.receivedQty) > 0 ? Number(item.receivedQty) : intake;
      if (rec <= 0) throw new Error("Received quantity must be greater than zero.");
      item.receivedQty = rec;
    }

    return prisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: params.storeId } });
      if (!store) throw new Error(`Store "${params.storeId}" not found.`);

      const warehouse = await tx.warehouse.findFirst({ where: { id: params.warehouseId, storeId: params.storeId } });
      if (!warehouse) throw new Error(`Warehouse "${params.warehouseId}" not found.`);

      const supplier = await tx.supplier.findFirst({ where: { id: params.supplierId, storeId: params.storeId } });
      if (!supplier) throw new Error(`Supplier "${params.supplierId}" not found.`);

      // Validate PO if linked
      let po: any = null;
      if (params.purchaseOrderId) {
        po = await tx.purchaseOrder.findUnique({
          where: { id: params.purchaseOrderId },
          include: { items: true },
        });
        if (!po) throw new Error("Linked Purchase Order not found.");
        if (po.status !== "Approved" && po.status !== "Sent" && po.status !== "Partially Received") {
          throw new Error(`Cannot issue GRN against PO #${po.poNumber} in status "${po.status}". Must be Approved or Sent.`);
        }
      }

      // Generate sequential GRN number: GRN-000001, GRN-000002...
      const lastGRN = await tx.goodsReceiptNote.findFirst({
        where: { storeId: params.storeId },
        orderBy: { createdAt: "desc" },
      });
      const lastNum = lastGRN ? parseInt(lastGRN.grnNumber.replace(/\D/g, ""), 10) || 0 : 0;
      const grnNumber = `GRN-${String(lastNum + 1).padStart(6, "0")}`;

      // Calculate totals
      let subtotal = 0;
      let totalTax = 0;

      for (const item of params.items) {
        const accepted = item.acceptedQty !== undefined ? item.acceptedQty : item.receivedQty;
        const lineGross = accepted * item.purchasePrice;
        const gst = item.gstRate || 0;
        const lineTax = (lineGross * gst) / 100;
        subtotal += lineGross;
        totalTax += lineTax;
      }

      const freight = params.freightCharges || 0;
      const other = params.otherCharges || 0;
      const grandTotal = subtotal + totalTax + freight + other;

      const grn = await tx.goodsReceiptNote.create({
        data: {
          grnNumber,
          storeId: params.storeId,
          supplierId: params.supplierId,
          warehouseId: params.warehouseId,
          purchaseOrderId: params.purchaseOrderId || null,
          receivedById: params.userId,
          receiptDate: new Date(),
          invoiceNumber: params.invoiceNumber || null,
          invoiceDate: params.invoiceDate ? new Date(params.invoiceDate) : null,
          vehicleNumber: params.vehicleNumber || null,
          transporterName: params.transporterName || null,
          remarks: params.remarks || null,
          subtotal,
          taxAmount: totalTax,
          freightCharges: freight,
          otherCharges: other,
          totalAmount: grandTotal,
          status: "Received",
        },
      });

      let hasDamagedGoods = false;

      for (const item of params.items) {
        const product = await tx.product.findUnique({ where: { id: item.productId } });
        if (!product) throw new Error(`Product "${item.productId}" not found.`);

        const accepted = item.acceptedQty !== undefined ? item.acceptedQty : item.receivedQty;
        const rejected = item.rejectedQty || 0;
        const damaged = item.damagedQty || 0;

        if (damaged > 0) hasDamagedGoods = true;

        // Check PO item limit if linked
        if (params.purchaseOrderId && po) {
          const poItem = po.items.find((i: any) => i.productId === item.productId);
          if (poItem) {
            const pendingQty = Math.max(0, poItem.quantity - poItem.receivedQuantity);
            if (item.receivedQty > pendingQty) {
              throw new Error(`Received quantity (${item.receivedQty}) for "${product.name}" exceeds pending order quantity (${pendingQty}).`);
            }

            await tx.purchaseItem.update({
              where: { id: poItem.id },
              data: { receivedQuantity: { increment: item.receivedQty } },
            });
          }
        }

        const lineGross = accepted * item.purchasePrice;
        const lineTax = (lineGross * (item.gstRate || 0)) / 100;
        const lineTotal = lineGross + lineTax;

        // Create GRN Item
        await tx.gRNItem.create({
          data: {
            grnId: grn.id,
            purchaseOrderItemId: item.purchaseItemId || null,
            productId: item.productId,
            orderedQty: item.orderedQty || item.receivedQty,
            receivedQty: item.receivedQty,
            acceptedQty: accepted,
            rejectedQty: rejected,
            damagedQty: damaged,
            remainingQty: Math.max(0, (item.orderedQty || item.receivedQty) - item.receivedQty),
            purchasePrice: item.purchasePrice,
            taxPercent: item.gstRate || 0,
            lineTotal,
            batchNumber: item.batchNumber || null,
            manufacturingDate: item.manufacturingDate ? new Date(item.manufacturingDate) : null,
            expiryDate: item.expiryDate ? new Date(item.expiryDate) : null,
            remarks: item.remarks || null,
          },
        });

        // Create InventoryBatch for FEFO/FIFO tracking (for accepted goods)
        if (accepted > 0) {
          const batchNumber = item.batchNumber || `BATCH-${grnNumber}-${product.sku || item.productId.slice(-4).toUpperCase()}`;
          await tx.inventoryBatch.create({
            data: {
              productId: item.productId,
              warehouseId: params.warehouseId,
              supplierId: params.supplierId,
              batchNumber,
              quantityReceived: accepted,
              quantityAvailable: accepted,
              quantitySold: 0,
              unitCost: item.purchasePrice,
              sellingPrice: item.sellingPrice || Number(product.sellingPrice) || 0,
              manufacturingDate: item.manufacturingDate ? new Date(item.manufacturingDate) : null,
              expiryDate: item.expiryDate ? new Date(item.expiryDate) : null,
              purchaseId: params.purchaseOrderId || null,
              status: "Active",
            },
          });

          // Sync current stock & available stock
          await syncInventory(item.productId, params.warehouseId, tx);

          // Record Stock Movement
          await recordStockMovement({
            productId: item.productId,
            warehouseId: params.warehouseId,
            userId: params.userId,
            movementType: "Purchase",
            referenceType: "GRN",
            referenceId: grn.id,
            quantity: accepted,
            unitCost: item.purchasePrice,
            remarks: `Goods Receipt Note #${grnNumber}`,
            tx,
          });

          // Update Product last purchase price
          await tx.product.update({
            where: { id: item.productId },
            data: { purchasePrice: item.purchasePrice },
          });
        }
      }

      // Update PO status if linked
      if (params.purchaseOrderId) {
        await PurchaseEngine._updatePOReceiptStatus(params.purchaseOrderId, tx);
      }

      // GL Entries: Debit Inventory Asset 1200, Debit Input GST 1210, Credit GR/IR Clearing 2010.
      //
      // BUG-007 fix (see docs/audit/BUG_AND_ERROR_REPORT.md): this used to credit Accounts
      // Payable directly here, AND PurchaseInvoiceEngine credited Accounts Payable again when
      // the GRN was invoiced — double-booking the liability on every normal GRN->Invoice cycle.
      // Receiving goods now books the provisional liability into a GR/IR suspense account
      // instead of the supplier's real Accounts Payable / SupplierLedger / outstandingPayable.
      // Those supplier-specific balances are only recognized once the matching Purchase
      // Invoice is posted (PurchaseInvoiceEngine clears this GR/IR entry at that point).
      if (subtotal > 0) {
        await postVoucherTransaction({
          storeId: params.storeId,
          userId: params.userId,
          voucherNumber: grnNumber,
          voucherType: "Goods Receipt Note",
          referenceType: "GRN",
          referenceId: grn.id,
          transactionDate: new Date(),
          warehouseId: params.warehouseId,
          description: `GRN #${grnNumber} - Inventory Received from Supplier (pending invoice match)`,
          lines: [
            { accountCode: ACCOUNT_CODES.INVENTORY_ASSET, debit: subtotal, credit: 0, description: "Inventory Asset (Received Stock)" },
            ...(totalTax > 0 ? [{ accountCode: ACCOUNT_CODES.INPUT_GST, debit: totalTax, credit: 0, description: "Input GST (Purchase)" }] : []),
            { accountCode: ACCOUNT_CODES.GRN_CLEARING, debit: 0, credit: subtotal + totalTax, description: "GR/IR Clearing (Goods Received, Invoice Pending)" },
          ],
          tx,
        });
      }

      // Audit Log
      await createAuditLog({
        userId: params.userId,
        module: "Goods Receipt Note",
        action: "Created",
        description: `GRN #${grnNumber} created for ₹${grandTotal.toFixed(2)}`,
        referenceId: grn.id,
        tx,
      });

      // Notification
      await createNotification({
        storeId: params.storeId,
        userId: params.userId,
        title: `Goods Received: GRN #${grnNumber}`,
        message: `Received ${params.items.length} product(s) at warehouse. Total value: ₹${grandTotal.toFixed(2)}`,
        type: hasDamagedGoods ? "warning" : "success",
        module: "Goods Receipt Note",
        referenceId: grn.id,
      });

      return grn;
    });
  }

  static async cancelGRN(grnId: string, userId: string, remarks?: string) {
    return prisma.$transaction(async (tx) => {
      const grn = await tx.goodsReceiptNote.findUnique({
        where: { id: grnId },
        include: { items: true },
      });

      if (!grn) throw new Error("Goods Receipt Note not found.");
      if (grn.status === "Cancelled") throw new Error("GRN is already cancelled.");

      const updated = await tx.goodsReceiptNote.update({
        where: { id: grnId },
        data: { status: "Cancelled", remarks: remarks ? `${grn.remarks || ""}\nCancelled: ${remarks}` : grn.remarks },
      });

      await createAuditLog({
        userId,
        module: "Goods Receipt Note",
        action: "Cancelled",
        description: `GRN #${grn.grnNumber} cancelled`,
        referenceId: grnId,
        tx,
      });

      return updated;
    });
  }

  private static async _updatePOReceiptStatus(poId: string, tx: any) {
    const poItems = await tx.purchaseItem.findMany({ where: { purchaseOrderId: poId } });
    const allReceived = poItems.every((i: any) => i.receivedQuantity >= i.quantity);
    const anyReceived = poItems.some((i: any) => i.receivedQuantity > 0);
    const newStatus = allReceived ? "Completed" : anyReceived ? "Partially Received" : "Approved";
    await tx.purchaseOrder.update({ where: { id: poId }, data: { status: newStatus } });
  }

  // ─── Module 4: Supplier Invoice ───────────────────────────────────────────

  static async createSupplierInvoice(params: CreateSupplierInvoiceParams) {
    return prisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: params.storeId } });
      if (!store) throw new Error(`Store "${params.storeId}" not found.`);

      const lastSI = await tx.supplierInvoice.findFirst({ where: { storeId: params.storeId }, orderBy: { createdAt: "desc" } });
      const lastNum = lastSI ? parseInt(lastSI.invoiceNumber.replace(/\D/g, "")) || 0 : 0;
      const invoiceNumber = `SI-${String(lastNum + 1).padStart(5, "0")}`;

      let subtotal = 0;
      for (const item of params.items) {
        const disc = 1 - (item.discountPercent || 0) / 100;
        subtotal += item.quantity * item.purchasePrice * disc;
      }
      const cgst = params.cgst || 0;
      const sgst = params.sgst || 0;
      const discount = params.discountAmount || 0;
      const total = subtotal + cgst + sgst - discount;

      const si = await tx.supplierInvoice.create({
        data: {
          invoiceNumber,
          storeId: params.storeId,
          supplierId: params.supplierId,
          purchaseOrderId: params.purchaseOrderId || null,
          grnId: params.grnId || null,
          dueDate: params.dueDate ? new Date(params.dueDate) : null,
          subtotal,
          discountAmount: discount,
          cgst,
          sgst,
          total,
          amountPaid: 0,
          amountDue: total,
          status: "Open",
          remarks: params.remarks || null,
        },
      });

      for (const item of params.items) {
        const disc = 1 - (item.discountPercent || 0) / 100;
        await tx.supplierInvoiceItem.create({
          data: {
            supplierInvoiceId: si.id,
            productId: item.productId,
            quantity: item.quantity,
            purchasePrice: item.purchasePrice,
            gstRate: item.gstRate || 0,
            discountPercent: item.discountPercent || 0,
            total: item.quantity * item.purchasePrice * disc,
          },
        });
      }

      // Create SupplierPayable record
      const dueDate = params.dueDate ? new Date(params.dueDate) : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      await tx.supplierPayable.create({
        data: {
          storeId: params.storeId,
          supplierId: params.supplierId,
          billNumber: invoiceNumber,
          billDate: new Date(),
          dueDate,
          billAmount: total,
          amountPaid: 0,
          amountOutstanding: total,
          status: "Open",
        },
      });

      await createAuditLog({ userId: params.userId, module: "Supplier Invoice", action: "Created", description: `Supplier Invoice #${invoiceNumber} for ₹${total.toFixed(2)}`, referenceId: si.id, tx });
      return si;
    });
  }

  // ─── Module 5: Purchase Return ────────────────────────────────────────────

  static async createPurchaseReturn(params: CreatePurchaseReturnParams) {
    return prisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: params.storeId } });
      if (!store) throw new Error(`Store "${params.storeId}" not found.`);

      const lastPR = await tx.purchaseReturn.findFirst({ where: { storeId: params.storeId }, orderBy: { createdAt: "desc" } });
      const lastNum = lastPR ? parseInt(lastPR.returnNumber.replace(/\D/g, "")) || 0 : 0;
      const returnNumber = `PRN-${String(lastNum + 1).padStart(5, "0")}`;

      let subtotal = 0;
      const cgstTotal = 0, sgstTotal = 0;
      for (const item of params.items) {
        subtotal += item.quantity * item.purchasePrice;
      }
      const total = subtotal + cgstTotal + sgstTotal;

      const ret = await tx.purchaseReturn.create({
        data: {
          returnNumber,
          storeId: params.storeId,
          supplierId: params.supplierId,
          warehouseId: params.warehouseId,
          purchaseOrderId: params.purchaseOrderId || null,
          reason: params.reason,
          remarks: params.remarks || null,
          subtotal,
          cgst: cgstTotal,
          sgst: sgstTotal,
          total,
          status: "Completed",
          createdById: params.userId,
        },
      });

      for (const item of params.items) {
        await tx.purchaseReturnItem.create({
          data: {
            purchaseReturnId: ret.id,
            productId: item.productId,
            batchId: item.batchId || null,
            quantity: item.quantity,
            purchasePrice: item.purchasePrice,
            gstRate: item.gstRate || 0,
            total: item.quantity * item.purchasePrice,
            reason: item.reason || null,
          },
        });

        // Deduct from InventoryBatch
        if (item.batchId) {
          await tx.inventoryBatch.update({
            where: { id: item.batchId },
            data: { quantityAvailable: { decrement: item.quantity } },
          });
        } else {
          const batch = await tx.inventoryBatch.findFirst({
            where: { productId: item.productId, warehouseId: params.warehouseId, status: "Active", quantityAvailable: { gt: 0 } },
            orderBy: { expiryDate: "asc" },
          });
          if (batch) {
            await tx.inventoryBatch.update({
              where: { id: batch.id },
              data: { quantityAvailable: { decrement: Math.min(item.quantity, batch.quantityAvailable) } },
            });
          }
        }

        await syncInventory(item.productId, params.warehouseId, tx);

        await recordStockMovement({
          productId: item.productId,
          warehouseId: params.warehouseId,
          userId: params.userId,
          movementType: "Purchase Return",
          referenceType: "PurchaseReturn",
          referenceId: ret.id,
          quantity: -item.quantity,
          unitCost: item.purchasePrice,
          remarks: `Purchase Return #${returnNumber}: ${params.reason}`,
          tx,
        });
      }

      // GL: Debit AP, Credit Inventory Asset
      await postVoucherTransaction({
        storeId: params.storeId,
        userId: params.userId,
        voucherNumber: returnNumber,
        voucherType: "Purchase Return",
        referenceType: "PurchaseReturn",
        referenceId: ret.id,
        transactionDate: new Date(),
        warehouseId: params.warehouseId,
        description: `Purchase Return #${returnNumber}`,
        lines: [
          { accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE, debit: total, credit: 0, description: "AP Debit (Return)" },
          { accountCode: ACCOUNT_CODES.INVENTORY_ASSET, debit: 0, credit: subtotal, description: "Inventory Credit (Return)" },
          ...(cgstTotal > 0 ? [{ accountCode: ACCOUNT_CODES.INPUT_GST, debit: 0, credit: cgstTotal + sgstTotal, description: "GST Reversal (Return)" }] : []),
        ],
        tx,
      });

      // Supplier Credit Note
      await tx.supplierNote.create({
        data: {
          noteNumber: `CN-${returnNumber}`,
          storeId: params.storeId,
          supplierId: params.supplierId,
          noteType: "Credit Note",
          amount: total,
          remarks: `Auto-generated credit note for ${returnNumber}`,
          referenceId: ret.id,
        },
      });

      // Update Supplier outstanding
      await tx.supplier.update({
        where: { id: params.supplierId },
        data: { outstandingPayable: { decrement: total } },
      });

      const sup = await tx.supplier.findUnique({ where: { id: params.supplierId } });
      await tx.supplierLedger.create({
        data: {
          storeId: params.storeId || sup?.storeId || "default-store-id",
          supplierId: params.supplierId,
          referenceType: "Purchase Return",
          referenceNo: returnNumber,
          description: `Purchase Return #${returnNumber}`,
          debit: total,
          credit: 0,
          balance: Number(sup?.outstandingPayable || 0),
        },
      });

      await createAuditLog({ userId: params.userId, module: "Purchase Return", action: "Created", description: `Return #${returnNumber} for ₹${total.toFixed(2)}`, referenceId: ret.id, tx });
      return ret;
    });
  }

  // ─── Module 7: Supplier Payment ───────────────────────────────────────────

  static async recordSupplierPayment(params: {
    storeId: string;
    userId: string;
    supplierId: string;
    amount: number;
    paymentMethod: string;
    payableId?: string;
    bankAccountId?: string;
    cashAccountId?: string;
    referenceNumber?: string;
    remarks?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const lastPay = await tx.supplierPayment.findFirst({ where: { storeId: params.storeId }, orderBy: { createdAt: "desc" } });
      const lastNum = lastPay ? parseInt(lastPay.paymentNumber.replace(/\D/g, "")) || 0 : 0;
      const paymentNumber = `SPY-${String(lastNum + 1).padStart(5, "0")}`;

      const payment = await tx.supplierPayment.create({
        data: {
          storeId: params.storeId,
          supplierId: params.supplierId,
          paymentNumber,
          paymentMethod: params.paymentMethod,
          amount: params.amount,
          bankAccountId: params.bankAccountId || null,
          cashAccountId: params.cashAccountId || null,
          referenceNumber: params.referenceNumber || null,
          remarks: params.remarks || null,
          paidBy: params.userId,
        },
      });

      if (params.payableId) {
        await tx.supplierPaymentAllocation.create({
          data: { supplierPaymentId: payment.id, payableId: params.payableId, allocatedAmount: params.amount },
        });
        const payable = await tx.supplierPayable.findUnique({ where: { id: params.payableId } });
        if (payable) {
          const newPaid = Number(payable.amountPaid) + params.amount;
          const newOutstanding = Number(payable.billAmount) - newPaid;
          await tx.supplierPayable.update({
            where: { id: params.payableId },
            data: {
              amountPaid: newPaid,
              amountOutstanding: Math.max(0, newOutstanding),
              status: newOutstanding <= 0 ? "Paid" : "Partially Paid",
              lastPaymentDate: new Date(),
            },
          });
        }
      }

      await tx.supplier.update({ where: { id: params.supplierId }, data: { outstandingPayable: { decrement: params.amount } } });

      const sup = await tx.supplier.findUnique({ where: { id: params.supplierId } });
      await tx.supplierLedger.create({
        data: {
          storeId: params.storeId || sup?.storeId || "default-store-id",
          supplierId: params.supplierId,
          referenceType: "Payment",
          referenceNo: paymentNumber,
          description: `Supplier Payment #${paymentNumber}`,
          debit: params.amount,
          credit: 0,
          balance: Number(sup?.outstandingPayable || 0),
        },
      });

      const debitAccount = params.paymentMethod === "Cash" ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK;
      await postVoucherTransaction({
        storeId: params.storeId,
        userId: params.userId,
        voucherNumber: paymentNumber,
        voucherType: "Supplier Payment",
        referenceType: "SupplierPayment",
        referenceId: payment.id,
        transactionDate: new Date(),
        warehouseId: "",
        description: `Supplier Payment #${paymentNumber}`,
        lines: [
          { accountCode: ACCOUNT_CODES.ACCOUNTS_PAYABLE, debit: params.amount, credit: 0, description: "AP Settlement" },
          { accountCode: debitAccount, debit: 0, credit: params.amount, description: "Cash/Bank outflow" },
        ],
        tx,
      });

      await createAuditLog({ userId: params.userId, module: "Supplier Payment", action: "Paid", description: `Payment ${paymentNumber} of ₹${params.amount.toFixed(2)} to supplier`, referenceId: payment.id, tx });
      return payment;
    });
  }
}
