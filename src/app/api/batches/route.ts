import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { recordStockMovement } from "@/lib/stockMovement";
import { z } from "zod";

const createBatchSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  warehouseId: z.string().min(1, "Warehouse is required"),
  batchNumber: z.string().min(1, "Batch number is required"),
  lotNumber: z.string().optional().nullable(),
  serialNumber: z.string().optional().nullable(),
  manufacturingDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
  purchaseId: z.string().optional().nullable(),
  quantityReceived: z.number().int().positive("Quantity received must be greater than zero"),
  unitCost: z.number().min(0).default(0),
  sellingPrice: z.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const productId = searchParams.get("productId");
    const warehouseId = searchParams.get("warehouseId");
    const supplierId = searchParams.get("supplierId");
    const status = searchParams.get("status") || "All";
    const expiryFilter = searchParams.get("expiryFilter") || "All";
    const recallFilter = searchParams.get("recalled");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = {
      product: { storeId: store.id },
    };

    if (search) {
      where.OR = [
        { batchNumber: { contains: search, mode: "insensitive" } },
        { lotNumber: { contains: search, mode: "insensitive" } },
        { serialNumber: { contains: search, mode: "insensitive" } },
        { product: { name: { contains: search, mode: "insensitive" } } },
        { product: { sku: { contains: search, mode: "insensitive" } } },
        { product: { barcode: { contains: search, mode: "insensitive" } } },
      ];
    }

    if (productId) where.productId = productId;
    if (warehouseId && warehouseId !== "All") where.warehouseId = warehouseId;
    if (supplierId && supplierId !== "All") where.supplierId = supplierId;

    if (status !== "All") where.status = status;
    if (recallFilter === "true") where.isRecalled = true;
    if (recallFilter === "false") where.isRecalled = false;

    // Expiry filters
    const now = new Date();
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const in7Days = new Date();
    in7Days.setDate(in7Days.getDate() + 7);
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);

    if (expiryFilter === "expired") {
      where.expiryDate = { lt: now };
    } else if (expiryFilter === "expiring_today") {
      where.expiryDate = { gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()), lte: todayEnd };
    } else if (expiryFilter === "expiring_7_days") {
      where.expiryDate = { gte: now, lte: in7Days };
    } else if (expiryFilter === "expiring_30_days") {
      where.expiryDate = { gte: now, lte: in30Days };
    }

    const [batches, totalCount] = await Promise.all([
      prisma.inventoryBatch.findMany({
        where,
        include: {
          product: { select: { id: true, name: true, sku: true, unit: true, purchasePrice: true, sellingPrice: true, trackBatch: true, trackSerial: true, trackExpiry: true } },
          warehouse: { select: { id: true, name: true, code: true } },
          supplier: { select: { id: true, name: true } },
        },
        orderBy: [{ expiryDate: "asc" }, { createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.inventoryBatch.count({ where }),
    ]);

    const mapped = batches.map((b) => {
      const isExpired = b.expiryDate ? new Date(b.expiryDate) < now : false;
      const isNearExpiry = b.expiryDate ? !isExpired && new Date(b.expiryDate) <= in30Days : false;
      const batchValue = Number((b.quantityAvailable * Number(b.unitCost)).toFixed(2));

      return {
        id: b.id,
        productId: b.productId,
        productName: b.product.name,
        sku: b.product.sku,
        unit: b.product.unit,
        warehouseId: b.warehouseId,
        warehouseName: b.warehouse.name,
        supplierId: b.supplierId,
        supplierName: b.supplier ? b.supplier.name : "N/A",
        batchNumber: b.batchNumber,
        lotNumber: b.lotNumber || "—",
        serialNumber: b.serialNumber || "—",
        manufacturingDate: b.manufacturingDate ? b.manufacturingDate.toISOString().split("T")[0] : null,
        expiryDate: b.expiryDate ? b.expiryDate.toISOString().split("T")[0] : null,
        receivedDate: b.receivedDate.toISOString(),
        quantityReceived: b.quantityReceived,
        quantityAvailable: b.quantityAvailable,
        quantityReserved: b.quantityReserved,
        quantitySold: b.quantitySold,
        quantityDamaged: b.quantityDamaged,
        quantityReturned: b.quantityReturned,
        unitCost: Number(b.unitCost),
        sellingPrice: Number(b.sellingPrice),
        status: b.isRecalled ? "Recalled" : isExpired ? "Expired" : isNearExpiry ? "Near Expiry" : b.status,
        isRecalled: b.isRecalled,
        recallReason: b.recallReason || null,
        notes: b.notes || "",
        batchValue,
      };
    });

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Batch Viewed",
        description: `Viewed ${mapped.length} inventory batch records`,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      batches: mapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/batches error:", error);
    return NextResponse.json({ error: "Failed to fetch inventory batches" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = createBatchSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Check product & serial uniqueness
    const product = await prisma.product.findUnique({ where: { id: data.productId } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    if (data.serialNumber) {
      const existingSerial = await prisma.inventoryBatch.findFirst({
        where: { productId: data.productId, serialNumber: data.serialNumber.trim() },
      });
      if (existingSerial) {
        return NextResponse.json(
          { error: `Serial Number "${data.serialNumber}" already exists for product "${product.name}". Serial numbers must be unique.` },
          { status: 400 }
        );
      }
    }

    if (!product.allowDuplicateBatch) {
      const existingBatch = await prisma.inventoryBatch.findFirst({
        where: {
          productId: data.productId,
          warehouseId: data.warehouseId,
          batchNumber: data.batchNumber.trim(),
        },
      });
      if (existingBatch) {
        return NextResponse.json(
          { error: `Batch Number "${data.batchNumber}" already exists at warehouse for product "${product.name}". Duplicate batches disabled.` },
          { status: 400 }
        );
      }
    }

    const cost = data.unitCost || Number(product.purchasePrice);
    const price = data.sellingPrice || Number(product.sellingPrice);

    // Initial Status Evaluation
    const now = new Date();
    const expDate = data.expiryDate ? new Date(data.expiryDate) : null;
    let initialStatus = "Active";
    if (expDate) {
      if (expDate < now) initialStatus = "Expired";
      else {
        const in30Days = new Date();
        in30Days.setDate(in30Days.getDate() + 30);
        if (expDate <= in30Days) initialStatus = "Near Expiry";
      }
    }

    const createdBatch = await prisma.$transaction(async (tx) => {
      const batch = await tx.inventoryBatch.create({
        data: {
          productId: data.productId,
          warehouseId: data.warehouseId,
          batchNumber: data.batchNumber.trim(),
          lotNumber: data.lotNumber ? data.lotNumber.trim() : null,
          serialNumber: data.serialNumber ? data.serialNumber.trim() : null,
          manufacturingDate: data.manufacturingDate ? new Date(data.manufacturingDate) : null,
          expiryDate: expDate,
          supplierId: data.supplierId || null,
          purchaseId: data.purchaseId || null,
          quantityReceived: data.quantityReceived,
          quantityAvailable: data.quantityReceived,
          unitCost: cost,
          sellingPrice: price,
          status: initialStatus,
          notes: data.notes || null,
        },
      });

      // Record Stock Movement to increase warehouse stock accurately
      await recordStockMovement({
        productId: data.productId,
        warehouseId: data.warehouseId,
        userId: user.id,
        movementType: "Opening Stock",
        referenceType: "Opening Stock",
        referenceId: batch.id,
        quantity: data.quantityReceived,
        unitCost: cost,
        remarks: `New batch #${batch.batchNumber} created`,
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Batch Created",
        description: `Created inventory batch #${batch.batchNumber} (Qty: ${data.quantityReceived}, Product: ${product.name})`,
        referenceId: batch.id,
        tx,
      });

      return batch;
    });

    return NextResponse.json(createdBatch, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/batches error:", error);
    return NextResponse.json({ error: "Failed to create batch" }, { status: 500 });
  }
}
