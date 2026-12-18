import { prisma } from "@/lib/prisma";
import { createAuditLog } from "@/lib/auditLogger";
import { syncInventory } from "@/lib/inventorySync";
import { recordStockMovement } from "@/lib/inventory/StockMovementEngine";
import { addProductBarcode, assertBarcodeFree } from "@/lib/barcode/lookup";

export interface CreateProductParams {
  storeId: string;
  userId: string;
  userName?: string;
  name: string;
  sku?: string | null;
  barcode?: string | null;
  manufacturerBarcode?: string | null;
  internalBarcode?: string | null;
  barcodeType?: string | null;
  barcodeSource?: string | null;
  description?: string | null;
  categoryId?: string | null;
  category?: string | null;
  warehouseId?: string | null;
  brand?: string | null;
  unit?: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp?: number | null;
  taxPercentage?: number | null;
  discountPercentage?: number | null;
  gstRate?: number | null;
  openingStock?: number;
  minStock?: number;
  reorderLevel?: number;
  maximumStock?: number;
  status?: "Active" | "Inactive";
  imageUrl?: string | null;
  hsnCode?: string | null;
  weight?: string | null;
  dimensions?: string | null;
  preferredSupplierId?: string | null;
  // Where the MRP and the product details came from (all optional)
  mrpSource?: string | null;
  mrpStatus?: string | null;
  dataSource?: string | null;
  dataRetrievedAt?: Date | null;
  // Opening batch details, when known
  batchNumber?: string | null;
  expiryDate?: Date | null;
  // More than 1 when the barcode is on a box or pack of this many units
  packSize?: number;
}

export interface UpdateProductParams {
  storeId: string;
  userId: string;
  userName?: string;
  productId: string;
  name: string;
  description?: string | null;
  sku?: string | null;
  barcode?: string | null;
  manufacturerBarcode?: string | null;
  internalBarcode?: string | null;
  barcodeType?: string | null;
  barcodeSource?: string | null;
  brand?: string | null;
  categoryId?: string | null;
  category?: string | null;
  warehouseId?: string | null;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp?: number | null;
  taxPercentage?: number | null;
  discountPercentage?: number | null;
  gstRate?: number | null;
  minStock?: number;
  reorderLevel?: number;
  maximumStock?: number;
  status?: "Active" | "Inactive";
  imageUrl?: string | null;
  hsnCode?: string | null;
  weight?: string | null;
  dimensions?: string | null;
  // Set only when the MRP is being changed
  mrpSource?: string | null;
  mrpStatus?: string | null;
}

export interface GetProductsParams {
  storeId: string;
  search?: string;
  category?: string;
  warehouse?: string;
  brand?: string;
  status?: string;
  lowStock?: boolean;
  outOfStock?: boolean;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  page?: number;
  limit?: number;
}

export class ProductEngine {
  /**
   * Enterprise Product Creation inside an ACID Prisma Transaction.
   * Auto-initializes:
   * - Category (creates if needed)
   * - Target Warehouse (resolves or creates default)
   * - Barcode, SKU, QR code payload
   * - Product DB record
   * - Inventory record
   * - InventoryBatch record (for FIFO/FEFO)
   * - StockMovement (for Opening Stock audit trail)
   * - Inventory currentStock sync
   * - Audit Log entry
   */
  static async createProduct(params: CreateProductParams) {
    console.log(`[PRODUCT ENGINE :: CREATE START] Store: ${params.storeId}, Product Name: "${params.name}"`);

    return prisma.$transaction(async (tx) => {
      const store = await tx.store.findUnique({ where: { id: params.storeId } });
      if (!store) throw new Error(`Store with ID "${params.storeId}" not found.`);

      // 1. Resolve or Create Category
      let categoryId = params.categoryId || null;
      if (!categoryId && params.category) {
        let cat = await tx.category.findFirst({
          where: { storeId: params.storeId, name: { equals: params.category.trim(), mode: "insensitive" } },
        });
        if (!cat) {
          cat = await tx.category.create({
            data: { storeId: params.storeId, name: params.category.trim(), status: "Active" },
          });
          console.log(`[PRODUCT ENGINE] Created new category: "${cat.name}" (${cat.id})`);
        }
        categoryId = cat.id;
      }

      if (!categoryId) {
        let defaultCat = await tx.category.findFirst({ where: { storeId: params.storeId } });
        if (!defaultCat) {
          defaultCat = await tx.category.create({
            data: { storeId: params.storeId, name: "General Merchandise", status: "Active" },
          });
          console.log(`[PRODUCT ENGINE] Created default Category "General Merchandise"`);
        }
        categoryId = defaultCat.id;
      }

      // 2. Resolve Target Warehouse
      let warehouseId = params.warehouseId || null;
      if (warehouseId) {
        const wh = await tx.warehouse.findFirst({ where: { id: warehouseId, storeId: params.storeId } });
        if (!wh) warehouseId = null;
      }

      if (!warehouseId) {
        let defaultWh = await tx.warehouse.findFirst({ where: { storeId: params.storeId, isDefault: true } }) ||
                        await tx.warehouse.findFirst({ where: { storeId: params.storeId } });
        if (!defaultWh) {
          defaultWh = await tx.warehouse.create({
            data: {
              storeId: params.storeId,
              name: "Main Warehouse",
              code: "WH-MAIN",
              location: "Store Primary Location",
              isDefault: true,
              status: "Active",
            },
          });
          console.log(`[PRODUCT ENGINE] Created default Warehouse "Main Warehouse" (${defaultWh.id})`);
        }
        warehouseId = defaultWh.id;
      }

      // 3. Generate SKU & Barcodes
      const cleanName = params.name.trim();
      const sku = params.sku && params.sku.trim()
        ? params.sku.trim().toUpperCase()
        : `SKU-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;

      const barcode = params.barcode && params.barcode.trim()
        ? params.barcode.trim()
        : sku;

      const mfgBarcode = params.manufacturerBarcode && params.manufacturerBarcode.trim()
        ? params.manufacturerBarcode.trim()
        : barcode;

      const intBarcode = params.internalBarcode && params.internalBarcode.trim()
        ? params.internalBarcode.trim()
        : barcode;

      const barcodeType = params.barcodeType || "Code128";
      const barcodeSource = params.barcodeSource || "BillMaster";

      // MRP is the printed price. When it is not known it stays empty (it is never copied from the
      // selling price), and the selling price may never be above a known MRP.
      const mrpVal = params.mrp && params.mrp > 0 ? params.mrp : null;
      if (mrpVal !== null && params.sellingPrice > mrpVal) {
        throw new Error(`Selling price (₹${params.sellingPrice}) cannot be more than the MRP (₹${mrpVal}).`);
      }
      const openingStock = params.openingStock || 0;

      // A barcode given by the user must not already belong to another product.
      const given = [params.barcode, params.manufacturerBarcode, params.internalBarcode]
        .map(c => (c || "").trim())
        .filter(Boolean);
      for (const code of new Set(given)) {
        await assertBarcodeFree(tx, params.storeId, code);
      }

      // 4. Create Product Record
      const product = await tx.product.create({
        data: {
          storeId: params.storeId,
          categoryId,
          warehouseId,
          name: cleanName,
          description: params.description ? params.description.trim() : null,
          sku,
          barcode,
          manufacturerBarcode: mfgBarcode,
          internalBarcode: intBarcode,
          barcodeType,
          barcodeSource,
          brand: params.brand ? params.brand.trim() : "Generic",
          unit: params.unit || "Piece",
          purchasePrice: params.purchasePrice,
          sellingPrice: params.sellingPrice,
          mrp: mrpVal,
          mrpSource: mrpVal !== null ? params.mrpSource ?? null : null,
          mrpStatus: mrpVal !== null ? params.mrpStatus ?? null : null,
          mrpUpdatedAt: mrpVal !== null ? new Date() : null,
          dataSource: params.dataSource ?? null,
          dataRetrievedAt: params.dataRetrievedAt ?? null,
          taxPercentage: params.taxPercentage || params.gstRate || 0,
          discountPercentage: params.discountPercentage || 0,
          gstRate: params.gstRate || params.taxPercentage || 0,
          openingStock,
          minStock: params.minStock !== undefined ? params.minStock : 10,
          reorderLevel: params.reorderLevel !== undefined ? params.reorderLevel : 10,
          maximumStock: params.maximumStock !== undefined ? params.maximumStock : 100,
          status: params.status || "Active",
          imageUrl: params.imageUrl || null,
          hsnCode: params.hsnCode || null,
          weight: params.weight || null,
          dimensions: params.dimensions || null,
          preferredSupplierId: params.preferredSupplierId || null,
          createdBy: params.userId,
          updatedBy: params.userId,
        },
      });

      // 5. Always Create Related Inventory Record to prevent orphaned products
      await tx.inventory.create({
        data: {
          warehouseId,
          productId: product.id,
          currentStock: openingStock,
        },
      });

      // 6. Always Create Default Initial Batch (required for FIFO/FEFO allocation)
      const batchNumber = params.batchNumber?.trim() || `BATCH-INIT-${sku}`;
      await tx.inventoryBatch.create({
        data: {
          productId: product.id,
          warehouseId,
          batchNumber,
          quantityReceived: openingStock,
          quantityAvailable: openingStock,
          quantitySold: 0,
          unitCost: params.purchasePrice,
          sellingPrice: params.sellingPrice,
          expiryDate: params.expiryDate || null,
          status: "Active",
        },
      });

      if (params.packSize && params.packSize > 1) {
        await addProductBarcode(tx, {
          storeId: params.storeId,
          productId: product.id,
          code: barcode,
          barcodeType,
          packSize: params.packSize,
          isPrimary: true,
        });
      }

      // 7. Record Stock Movement Log if openingStock > 0
      if (openingStock > 0) {
        await recordStockMovement({
          productId: product.id,
          warehouseId,
          userId: params.userId,
          movementType: "Opening Stock",
          referenceType: "Opening Stock",
          referenceId: product.id,
          quantity: openingStock,
          unitCost: params.purchasePrice,
          remarks: `Initial opening stock for product "${cleanName}"`,
          tx,
        });
      }

      // 8. Auto-Sync Inventory currentStock
      await syncInventory(product.id, warehouseId, tx);

      // 9. Audit Log
      await createAuditLog({
        userId: params.userId,
        module: "Product Management",
        action: "Product Created",
        description: `Created product "${cleanName}" (SKU: ${sku}, Barcode: ${barcode}, Opening Stock: ${openingStock})`,
        referenceId: product.id,
        tx,
      });

      console.log(`[PRODUCT ENGINE :: CREATE SUCCESS] ID: ${product.id}, SKU: ${sku}, Warehouse: ${warehouseId}`);
      return product;
    });
  }

  /**
   * Enterprise Product Update inside an ACID Prisma Transaction.
   */
  static async updateProduct(params: UpdateProductParams) {
    console.log(`[PRODUCT ENGINE :: UPDATE START] Store: ${params.storeId}, Product ID: ${params.productId}`);

    return prisma.$transaction(async (tx) => {
      const existing = await tx.product.findFirst({
        where: { id: params.productId, storeId: params.storeId, status: { not: "Deleted" } },
        include: { inventory: true },
      });

      if (!existing) {
        throw new Error(`Product "${params.productId}" not found or has been deleted.`);
      }

      if (params.sellingPrice < params.purchasePrice) {
        throw new Error("Selling Price must be greater than or equal to Purchase Price.");
      }

      const oldMrp = Number(existing.mrp ?? 0);
      const newMrp = params.mrp && params.mrp > 0 ? params.mrp : null;
      const mrpVal = newMrp ?? (oldMrp > 0 ? oldMrp : null);
      if (mrpVal !== null && mrpVal < params.sellingPrice) {
        throw new Error("MRP must be greater than or equal to Selling Price.");
      }
      // Only a really changed MRP gets a new source and date.
      const mrpChanged = newMrp !== null && newMrp !== oldMrp;

      // Resolve Category
      let categoryId = existing.categoryId;
      if (params.categoryId) {
        categoryId = params.categoryId;
      } else if (params.category) {
        let cat = await tx.category.findFirst({
          where: { storeId: params.storeId, name: { equals: params.category.trim(), mode: "insensitive" } },
        });
        if (!cat) {
          cat = await tx.category.create({
            data: { storeId: params.storeId, name: params.category.trim(), status: "Active" },
          });
        }
        categoryId = cat.id;
      }

      const cleanName = params.name.trim();
      const sku = params.sku ? params.sku.trim().toUpperCase() : existing.sku;
      const activeBarcode = params.barcode && params.barcode.trim() ? params.barcode.trim() : existing.barcode;
      const mfgBc = params.manufacturerBarcode !== undefined ? params.manufacturerBarcode : existing.manufacturerBarcode;
      const intBc = params.internalBarcode !== undefined ? params.internalBarcode : existing.internalBarcode;

      const qrPayload = JSON.stringify({
        id: params.productId,
        sku,
        name: cleanName,
        price: params.sellingPrice,
        barcode: activeBarcode,
      });

      const targetWarehouseId = params.warehouseId || existing.warehouseId;

      // Only changed barcodes are checked, so older records can still be edited.
      const before = [existing.barcode, existing.manufacturerBarcode, existing.internalBarcode];
      const changed = [activeBarcode, mfgBc, intBc]
        .map(c => (c || "").trim())
        .filter(c => c && !before.includes(c));
      for (const code of new Set(changed)) {
        await assertBarcodeFree(tx, params.storeId, code, params.productId);
      }

      const updated = await tx.product.update({
        where: { id: params.productId },
        data: {
          name: cleanName,
          description: params.description !== undefined ? params.description : existing.description,
          sku,
          barcode: activeBarcode,
          manufacturerBarcode: mfgBc,
          internalBarcode: intBc,
          barcodeSource: params.barcodeSource || existing.barcodeSource,
          barcodeType: params.barcodeType || existing.barcodeType,
          qrCode: qrPayload,
          brand: params.brand ? params.brand.trim() : existing.brand,
          categoryId,
          warehouseId: targetWarehouseId,
          unit: params.unit,
          purchasePrice: params.purchasePrice,
          sellingPrice: params.sellingPrice,
          ...(mrpChanged && {
            mrp: newMrp,
            mrpSource: params.mrpSource ?? null,
            mrpStatus: params.mrpStatus ?? null,
            mrpUpdatedAt: new Date(),
          }),
          taxPercentage: params.taxPercentage || params.gstRate || 0,
          discountPercentage: params.discountPercentage || 0,
          gstRate: params.gstRate || params.taxPercentage || 0,
          minStock: params.minStock !== undefined ? params.minStock : existing.minStock,
          reorderLevel: params.reorderLevel !== undefined ? params.reorderLevel : existing.reorderLevel,
          maximumStock: params.maximumStock !== undefined ? params.maximumStock : existing.maximumStock,
          status: params.status || existing.status,
          imageUrl: params.imageUrl !== undefined ? params.imageUrl : existing.imageUrl,
          hsnCode: params.hsnCode !== undefined ? params.hsnCode : existing.hsnCode,
          weight: params.weight !== undefined ? params.weight : existing.weight,
          dimensions: params.dimensions !== undefined ? params.dimensions : existing.dimensions,
          updatedBy: params.userName || params.userId,
        },
      });

      // Ensure Inventory record exists for target warehouse
      if (targetWarehouseId) {
        const invExists = await tx.inventory.findFirst({
          where: { warehouseId: targetWarehouseId, productId: params.productId },
        });
        if (!invExists) {
          await tx.inventory.create({
            data: { warehouseId: targetWarehouseId, productId: params.productId, currentStock: 0 },
          });
        }
      }

      await createAuditLog({
        userId: params.userId,
        module: "Product Management",
        action: "Edit Product",
        description: `Updated product "${cleanName}" (SKU: ${sku})`,
        referenceId: updated.id,
        tx,
      });

      console.log(`[PRODUCT ENGINE :: UPDATE SUCCESS] ID: ${updated.id}, SKU: ${sku}`);
      return updated;
    });
  }

  /**
   * Enterprise Soft Delete inside an ACID Prisma Transaction.
   * Enforces referential integrity checks against active Sales, Purchases, and Stock Movements.
   */
  static async softDeleteProduct(productId: string, storeId: string, userId: string, userName?: string) {
    console.log(`[PRODUCT ENGINE :: SOFT DELETE] Store: ${storeId}, Product ID: ${productId}`);

    return prisma.$transaction(async (tx) => {
      const p = await tx.product.findFirst({
        where: { id: productId, storeId },
      });

      if (!p || p.status === "Deleted") {
        throw new Error(`Product "${productId}" not found or already deleted.`);
      }

      const [salesCount, purchasesCount, transactionsCount] = await Promise.all([
        tx.saleItem.count({ where: { productId } }),
        tx.purchaseItem.count({ where: { productId } }),
        tx.inventoryTransaction.count({ where: { productId } }),
      ]);

      if (salesCount > 0 || purchasesCount > 0 || transactionsCount > 0) {
        throw new Error(`Cannot delete product "${p.name}". It is referenced in active records (${salesCount} Sales, ${purchasesCount} Purchases, ${transactionsCount} Stock Transactions).`);
      }

      const deletedProduct = await tx.product.update({
        where: { id: productId },
        data: { status: "Deleted", updatedBy: userName || userId },
      });

      await createAuditLog({
        userId,
        module: "Product Management",
        action: "Delete Product",
        description: `Soft deleted product "${p.name}" (SKU: ${p.sku})`,
        referenceId: p.id,
        tx,
      });

      console.log(`[PRODUCT ENGINE :: DELETE SUCCESS] Soft deleted "${p.name}" (${p.id})`);
      return deletedProduct;
    });
  }

  /**
   * Fetch products matching storeId and filters.
   */
  static async getProducts(params: GetProductsParams) {
    const {
      storeId,
      search = "",
      category = "All",
      warehouse = "All",
      brand = "All",
      status = "All",
      lowStock = false,
      outOfStock = false,
      sortBy = "createdAt",
      sortOrder = "desc",
      page = 1,
      limit = 100,
    } = params;

    // 1. Log Prisma query result before applying any filters
    const totalDbProductsCount = await prisma.product.count({
      where: storeId ? { storeId } : {},
    });
    const rawDbProductsBeforeFilters = await prisma.product.findMany({
      where: storeId ? { storeId } : {},
      select: { id: true, name: true, sku: true, status: true, storeId: true },
    });
    console.log(`[ProductEngine] Total products in database: ${totalDbProductsCount}`);
    console.log(`[ProductEngine] Raw Prisma query result before filters (${rawDbProductsBeforeFilters.length} products):`, rawDbProductsBeforeFilters);

    // 2. Build structured AND filter clauses
    const whereConditions: any[] = [
      { status: { notIn: ["Deleted", "DELETED", "deleted"] } },
    ];

    if (storeId) {
      whereConditions.push({ storeId });
    }

    if (search && search.trim() !== "") {
      const q = search.trim();
      whereConditions.push({
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { sku: { contains: q, mode: "insensitive" } },
          { barcode: { contains: q, mode: "insensitive" } },
          { manufacturerBarcode: { contains: q, mode: "insensitive" } },
          { internalBarcode: { contains: q, mode: "insensitive" } },
          { brand: { contains: q, mode: "insensitive" } },
          { barcodes: { some: { code: { contains: q, mode: "insensitive" } } } },
        ],
      });
    }

    // Do NOT apply category filter if "All" is selected
    if (category && category !== "All" && category !== "all") {
      whereConditions.push({
        OR: [
          { categoryId: category },
          { category: { name: { equals: category, mode: "insensitive" } } },
        ],
      });
    }

    if (brand && brand !== "All" && brand !== "all") {
      whereConditions.push({
        brand: { equals: brand, mode: "insensitive" },
      });
    }

    if (status && status !== "All" && status !== "all" && status !== "Out of Stock") {
      whereConditions.push({
        status: { equals: status, mode: "insensitive" },
      });
    }

    // Do NOT apply warehouse filter if "All" is selected
    if (warehouse && warehouse !== "All" && warehouse !== "all") {
      whereConditions.push({
        OR: [
          { warehouseId: warehouse },
          { warehouse: { name: { equals: warehouse, mode: "insensitive" } } },
          {
            inventory: {
              some: {
                OR: [
                  { warehouseId: warehouse },
                  { warehouse: { name: { equals: warehouse, mode: "insensitive" } } },
                ],
              },
            },
          },
        ],
      });
    }

    const where: any = { AND: whereConditions };

    let orderBy: any = { createdAt: sortOrder };
    if (sortBy === "name") orderBy = { name: sortOrder };
    if (sortBy === "sku") orderBy = { sku: sortOrder };
    if (sortBy === "sellingPrice") orderBy = { sellingPrice: sortOrder };

    const dbProducts = await prisma.product.findMany({
      where,
      include: {
        category: true,
        warehouse: true,
        barcodes: { select: { code: true, packSize: true } },
        inventory: {
          include: { warehouse: true },
        },
        inventoryBatches: {
          where: {
            isRecalled: false,
            quantityAvailable: { gt: 0 },
            status: { notIn: ["Recalled", "Expired", "Disposed"] },
          },
        },
      },
      orderBy,
    });

    let mappedProducts = dbProducts.map((p) => {
      const batchStockSum = p.inventoryBatches.reduce((sum, b) => sum + b.quantityAvailable, 0);
      const inventoryStockSum = p.inventory.reduce((sum, inv) => sum + inv.currentStock, 0);
      const currentStock = Math.max(batchStockSum, inventoryStockSum);
      const reservedStock = p.reservedStock || 0;
      const availableStock = Math.max(0, currentStock - reservedStock);
      const primaryWh = p.warehouse?.name || p.inventory[0]?.warehouse?.name || "Main Store";

      const effectiveStatus = availableStock === 0 ? "Out of Stock" : p.status;

      return {
        id: p.id,
        name: p.name,
        description: p.description || "",
        sku: p.sku,
        barcode: p.barcode || p.manufacturerBarcode || p.internalBarcode || "",
        manufacturerBarcode: p.manufacturerBarcode || "",
        internalBarcode: p.internalBarcode || "",
        barcodes: p.barcodes,
        brand: p.brand || "Generic",
        category: p.category ? p.category.name : "General",
        categoryId: p.categoryId,
        warehouseId: p.warehouseId || p.inventory[0]?.warehouseId || null,
        warehouseName: primaryWh,
        unit: p.unit,
        purchasePrice: Number(p.purchasePrice),
        sellingPrice: Number(p.sellingPrice),
        mrp: p.mrp ? Number(p.mrp) : 0,
        mrpStatus: p.mrpStatus || "",
        mrpSource: p.mrpSource || "",
        taxPercentage: Number(p.taxPercentage || p.gstRate || 0),
        discountPercentage: Number(p.discountPercentage || 0),
        gstRate: Number(p.gstRate || 0),
        openingStock: p.openingStock,
        currentStock,
        reservedStock,
        availableStock,
        stock: availableStock,
        minStock: p.minStock,
        reorderLevel: p.reorderLevel,
        maximumStock: p.maximumStock,
        status: effectiveStatus,
        imageUrl: p.imageUrl || "",
        hsnCode: p.hsnCode || "",
        weight: p.weight || "",
        dimensions: p.dimensions || "",
        createdBy: p.createdBy || "System",
        updatedBy: p.updatedBy || "System",
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      };
    });

    if (status === "Out of Stock") {
      mappedProducts = mappedProducts.filter((p) => p.availableStock <= 0);
    }

    if (lowStock) {
      mappedProducts = mappedProducts.filter((p) => p.currentStock <= p.minStock && p.currentStock > 0);
    } else if (outOfStock) {
      mappedProducts = mappedProducts.filter((p) => p.availableStock <= 0);
    }

    const totalCount = mappedProducts.length;
    console.log(`[ProductEngine] Total products returned by the API: ${totalCount}`);
    const skip = (page - 1) * limit;
    const paginatedProducts = mappedProducts.slice(skip, skip + limit);

    return {
      products: paginatedProducts,
      totalCount,
      page,
      limit,
    };
  }

  /**
   * Synchronized Dashboard Product Statistics computation.
   * Guarantees Total Catalog, Low Stock, and Out of Stock match the product table exactly.
   */
  static async getDashboardStats(storeId: string) {
    const products = await prisma.product.findMany({
      where: { storeId, status: { not: "Deleted" } },
      include: {
        category: { select: { name: true } },
        inventory: true,
        inventoryBatches: {
          where: { isRecalled: false, quantityAvailable: { gt: 0 }, status: { notIn: ["Recalled", "Expired", "Disposed"] } },
        },
      },
    });

    let activeCount = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const lowStockList: any[] = [];
    const categoryMap: Record<string, number> = {};

    for (const p of products) {
      if (p.status === "Active") activeCount++;

      const batchSum = p.inventoryBatches.reduce((s, b) => s + b.quantityAvailable, 0);
      const invSum = p.inventory.reduce((s, i) => s + i.currentStock, 0);
      const currentStock = Math.max(batchSum, invSum);
      const availableStock = Math.max(0, currentStock - (p.reservedStock || 0));

      const catName = p.category?.name || "General";
      categoryMap[catName] = (categoryMap[catName] || 0) + currentStock;

      if (availableStock <= 0) {
        outOfStockCount++;
      } else if (currentStock <= p.minStock) {
        lowStockCount++;
        lowStockList.push({
          id: p.id,
          name: p.name,
          sku: p.sku,
          category: catName,
          minStock: p.minStock,
          stock: currentStock,
        });
      }
    }

    return {
      totalCatalog: products.length,
      activeCount,
      lowStockCount,
      outOfStockCount,
      lowStockProducts: lowStockList.slice(0, 10),
      categoryStats: Object.entries(categoryMap).map(([name, qty]) => ({ name, qty })),
    };
  }
}
