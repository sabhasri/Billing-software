import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const warehouseUpdateSchema = z.object({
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

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const { id } = await params;
    const wh = await prisma.warehouse.findUnique({
      where: { id },
      include: {
        manager: { select: { id: true, name: true, email: true, phone: true, role: true } },
        inventory: {
          include: {
            product: { select: { id: true, name: true, sku: true, purchasePrice: true, sellingPrice: true, minStock: true, status: true, category: true } },
          },
        },
        destTrans: {
          take: 5,
          orderBy: { createdAt: "desc" },
          include: { product: true, user: true },
        },
      },
    });

    if (!wh) {
      return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
    }

    let totalProducts = 0;
    let totalStock = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let totalValue = 0;

    for (const inv of wh.inventory) {
      totalProducts += 1;
      totalStock += inv.currentStock;
      const pPrice = Number(inv.product.purchasePrice) || 0;
      totalValue += inv.currentStock * pPrice;

      if (inv.currentStock <= 0) {
        outOfStockCount += 1;
      } else if (inv.currentStock <= inv.product.minStock) {
        lowStockCount += 1;
      }
    }

    return NextResponse.json({
      id: wh.id,
      code: wh.code || `WH-${wh.id.substring(0, 4).toUpperCase()}`,
      name: wh.name,
      description: wh.description || "",
      type: wh.type,
      managerId: wh.managerId,
      manager: wh.manager || { name: wh.managerName || "Unassigned", email: wh.email || "N/A", phone: wh.phone || "N/A" },
      phone: wh.phone || "N/A",
      email: wh.email || "N/A",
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
      metrics: {
        totalProducts,
        totalStock,
        lowStockCount,
        outOfStockCount,
        totalValue: Number(totalValue.toFixed(2)),
      },
      recentTransactions: wh.destTrans.map((t) => ({
        id: t.id,
        user: t.user?.name || "System",
        product: t.product?.name || "Product",
        quantity: t.quantity,
        type: t.transactionType,
        date: t.createdAt.toISOString(),
      })),
      createdAt: wh.createdAt.toISOString(),
      updatedAt: wh.updatedAt.toISOString(),
    });
  } catch (error: any) {
    console.error("GET /api/warehouses/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch warehouse details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("warehouses.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.warehouse.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
    }

    const body = await req.json();
    const validation = warehouseUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;
    const isDefaultChanged = data.isDefault && !existing.isDefault;
    const isStatusChanged = data.status !== existing.status;
    const isManagerChanged = data.managerId !== existing.managerId;

    let managerName = data.managerName || existing.managerName || "";
    if (data.managerId) {
      const mgrUser = await prisma.user.findUnique({ where: { id: data.managerId } });
      if (mgrUser) managerName = mgrUser.name;
    }

    const updatedWh = await prisma.$transaction(async (tx) => {
      if (isDefaultChanged) {
        await tx.warehouse.updateMany({
          where: { storeId: existing.storeId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const wh = await tx.warehouse.update({
        where: { id },
        data: {
          code: data.code ? data.code.trim().toUpperCase() : existing.code,
          name: data.name.trim(),
          description: data.description !== undefined ? data.description : existing.description,
          type: data.type,
          managerId: data.managerId !== undefined ? data.managerId : existing.managerId,
          managerName,
          phone: data.phone !== undefined ? data.phone : existing.phone,
          email: data.email !== undefined ? data.email : existing.email,
          address: data.address !== undefined ? data.address : existing.address,
          city: data.city !== undefined ? data.city : existing.city,
          state: data.state !== undefined ? data.state : existing.state,
          country: data.country || existing.country,
          postalCode: data.postalCode !== undefined ? data.postalCode : existing.postalCode,
          capacity: data.capacity,
          isDefault: data.isDefault,
          status: data.status,
          allowSales: data.allowSales,
          allowPurchases: data.allowPurchases,
          allowTransfers: data.allowTransfers,
          updatedBy: user.name,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Warehouse",
        action: "Warehouse Updated",
        description: `Updated warehouse details for "${wh.name}" (Code: ${wh.code})`,
        referenceId: wh.id,
        tx,
      });

      if (isDefaultChanged) {
        await createAuditLog({
          userId: user.id,
          module: "Warehouse",
          action: "Default Warehouse Changed",
          description: `Warehouse "${wh.name}" set as new system Default Warehouse`,
          referenceId: wh.id,
          tx,
        });
      }

      if (isStatusChanged) {
        await createAuditLog({
          userId: user.id,
          module: "Warehouse",
          action: "Warehouse Status Changed",
          description: `Warehouse "${wh.name}" status changed to ${wh.status}`,
          referenceId: wh.id,
          tx,
        });
      }

      if (isManagerChanged) {
        await createAuditLog({
          userId: user.id,
          module: "Warehouse",
          action: "Warehouse Manager Changed",
          description: `Manager for warehouse "${wh.name}" updated to ${managerName}`,
          referenceId: wh.id,
          tx,
        });
      }

      return wh;
    });

    return NextResponse.json(updatedWh);
  } catch (error: any) {
    console.error("PUT /api/warehouses/:id error:", error);
    return NextResponse.json({ error: "Failed to update warehouse: " + (error?.message || String(error)) }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("warehouses.delete");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const wh = await prisma.warehouse.findUnique({
      where: { id },
      include: { inventory: true },
    });

    if (!wh) {
      return NextResponse.json({ error: "Warehouse not found" }, { status: 404 });
    }

    if (wh.isDefault) {
      return NextResponse.json(
        { error: "Cannot delete or deactivate the Default Warehouse. Please set another warehouse as Default first." },
        { status: 400 }
      );
    }

    // Check inventory stock integrity constraint
    const totalStock = wh.inventory.reduce((sum, inv) => sum + inv.currentStock, 0);
    if (totalStock > 0) {
      return NextResponse.json(
        { error: `Cannot delete warehouse "${wh.name}". It contains ${totalStock} units of active stock. Please transfer or adjust stock first.` },
        { status: 400 }
      );
    }

    // Soft delete / set status to Inactive
    await prisma.$transaction(async (tx) => {
      await tx.warehouse.update({
        where: { id },
        data: { status: "Inactive", updatedBy: user.name },
      });

      await createAuditLog({
        userId: user.id,
        module: "Warehouse",
        action: "Warehouse Deleted",
        description: `Soft deleted / set status to Inactive for warehouse "${wh.name}" (Code: ${wh.code})`,
        referenceId: wh.id,
        tx,
      });
    });

    return NextResponse.json({
      success: true,
      message: `Warehouse "${wh.name}" set to Inactive (soft deleted).`,
    });
  } catch (error: any) {
    console.error("DELETE /api/warehouses/:id error:", error);
    return NextResponse.json({ error: "Failed to deactivate warehouse" }, { status: 500 });
  }
}
