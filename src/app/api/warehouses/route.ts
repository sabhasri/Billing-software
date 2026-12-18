import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const warehouseSchema = z.object({
  name: z.string().min(1, "Warehouse name is required"),
  code: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  type: z.enum(["Main Store", "Branch", "Distribution Center", "Godown", "Retail Outlet"]).default("Main Store"),
  managerId: z.string().optional().nullable(),
  managerName: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  country: z.string().default("India"),
  postalCode: z.string().optional().nullable(),
  capacity: z.number().int().min(0).default(10000),
  isDefault: z.boolean().default(false),
  status: z.enum(["Active", "Inactive"]).default("Active"),
  allowSales: z.boolean().default(true),
  allowPurchases: z.boolean().default(true),
  allowTransfers: z.boolean().default(true),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";
    const type = searchParams.get("type") || "All";
    const city = searchParams.get("city") || "All";

    const sortBy = searchParams.get("sortBy") || "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json([]);

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
        { city: { contains: search, mode: "insensitive" } },
        { managerName: { contains: search, mode: "insensitive" } },
      ];
    }

    if (status !== "All") where.status = status;
    if (type !== "All") where.type = type;
    if (city !== "All") where.city = city;

    let orderBy: any = { isDefault: "desc" };
    if (sortBy === "name") orderBy = [{ isDefault: "desc" }, { name: sortOrder }];
    if (sortBy === "createdAt") orderBy = [{ isDefault: "desc" }, { createdAt: sortOrder }];

    const [dbWarehouses, totalCount, rawInventory] = await Promise.all([
      prisma.warehouse.findMany({
        where,
        include: {
          manager: { select: { id: true, name: true, email: true, phone: true } },
        },
        orderBy,
        skip,
        take: limit,
      }),
      prisma.warehouse.count({ where }),
      prisma.inventory.findMany({
        where: { warehouse: { storeId: store.id } },
        include: {
          product: { select: { id: true, purchasePrice: true, sellingPrice: true } },
        },
      }),
    ]);

    // Aggregate inventory stats per warehouse
    const whMetrics: Record<string, { totalProducts: number; totalQuantity: number; totalValue: number }> = {};

    for (const inv of rawInventory) {
      if (!whMetrics[inv.warehouseId]) {
        whMetrics[inv.warehouseId] = { totalProducts: 0, totalQuantity: 0, totalValue: 0 };
      }
      whMetrics[inv.warehouseId].totalProducts += 1;
      whMetrics[inv.warehouseId].totalQuantity += inv.currentStock;
      whMetrics[inv.warehouseId].totalValue += inv.currentStock * Number(inv.product?.purchasePrice || 0);
    }

    const mappedWarehouses = dbWarehouses.map((wh) => {
      const metrics = whMetrics[wh.id] || { totalProducts: 0, totalQuantity: 0, totalValue: 0 };
      return {
        id: wh.id,
        code: wh.code || `WH-${wh.id.substring(0, 4).toUpperCase()}`,
        name: wh.name,
        description: wh.description || "",
        type: wh.type || "Main Store",
        managerId: wh.managerId,
        managerName: wh.manager?.name || wh.managerName || "Unassigned",
        phone: wh.phone || wh.manager?.phone || "N/A",
        email: wh.email || wh.manager?.email || "N/A",
        address: wh.address || wh.location || "N/A",
        city: wh.city || "Delhi",
        state: wh.state || "Delhi",
        country: wh.country || "India",
        postalCode: wh.postalCode || "",
        capacity: wh.capacity,
        status: wh.status,
        isDefault: wh.isDefault,
        allowSales: wh.allowSales,
        allowPurchases: wh.allowPurchases,
        allowTransfers: wh.allowTransfers,
        totalProducts: metrics.totalProducts,
        totalQuantity: metrics.totalQuantity,
        totalValue: Number(metrics.totalValue.toFixed(2)),
        createdAt: wh.createdAt.toISOString(),
        updatedAt: wh.updatedAt.toISOString(),
      };
    });

    if (sortBy === "inventoryValue") {
      mappedWarehouses.sort((a, b) => (sortOrder === "asc" ? a.totalValue - b.totalValue : b.totalValue - a.totalValue));
    } else if (sortBy === "products") {
      mappedWarehouses.sort((a, b) => (sortOrder === "asc" ? a.totalProducts - b.totalProducts : b.totalProducts - a.totalProducts));
    }

    if (!searchParams.has("page") && !searchParams.has("limit")) {
      return NextResponse.json(mappedWarehouses);
    }

    return NextResponse.json({
      warehouses: mappedWarehouses,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/warehouses error:", error);
    return NextResponse.json({ error: "Failed to fetch warehouses" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("warehouses.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const store = user.store;

    const body = await req.json();
    const validation = warehouseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;
    const name = data.name.trim();

    // Generate Code if empty
    let code = data.code ? data.code.trim().toUpperCase() : "";
    if (!code) {
      code = `WH-${Date.now().toString().slice(-4)}`;
    }

    // Check duplicate name
    const existingName = await prisma.warehouse.findFirst({
      where: { storeId: store.id, name: { equals: name, mode: "insensitive" } },
    });
    if (existingName) {
      return NextResponse.json({ error: `Warehouse with name '${name}' already exists.` }, { status: 400 });
    }

    // Resolve Manager Name
    let managerName = data.managerName || "";
    if (data.managerId) {
      const mgrUser = await prisma.user.findUnique({ where: { id: data.managerId } });
      if (mgrUser) managerName = mgrUser.name;
    }

    const createdWh = await prisma.$transaction(async (tx) => {
      // If marking as default, remove default from previous default warehouse
      if (data.isDefault) {
        await tx.warehouse.updateMany({
          where: { storeId: store.id, isDefault: true },
          data: { isDefault: false },
        });
      }

      const wh = await tx.warehouse.create({
        data: {
          storeId: store.id,
          code,
          name,
          description: data.description || null,
          type: data.type,
          managerId: data.managerId || null,
          managerName: managerName || null,
          phone: data.phone || null,
          email: data.email || null,
          address: data.address || null,
          city: data.city || null,
          state: data.state || null,
          country: data.country || "India",
          postalCode: data.postalCode || null,
          capacity: data.capacity,
          isDefault: data.isDefault,
          status: data.status,
          allowSales: data.allowSales,
          allowPurchases: data.allowPurchases,
          allowTransfers: data.allowTransfers,
          createdBy: user.name,
          updatedBy: user.name,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Warehouse",
        action: "Warehouse Created",
        description: `Created warehouse "${wh.name}" (Code: ${wh.code}, Type: ${wh.type})`,
        referenceId: wh.id,
        tx,
      });

      if (data.isDefault) {
        await createAuditLog({
          userId: user.id,
          module: "Warehouse",
          action: "Default Warehouse Changed",
          description: `Warehouse "${wh.name}" set as system Default Warehouse`,
          referenceId: wh.id,
          tx,
        });
      }

      return wh;
    });

    return NextResponse.json(createdWh, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/warehouses error:", error);
    return NextResponse.json({ error: "Failed to create warehouse: " + (error?.message || String(error)) }, { status: 500 });
  }
}
