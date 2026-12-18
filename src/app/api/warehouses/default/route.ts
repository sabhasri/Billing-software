import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const user = await getCurrentUser();
    let store: any = user?.store;
    if (!store) {
      store = await prisma.store.findFirst();
    }
    if (!store) {
      return NextResponse.json({ error: "Store not configured" }, { status: 404 });
    }

    // 1. Check user personal default warehouse
    let defaultWh: any = null;
    if (user?.defaultWarehouseId) {
      defaultWh = await prisma.warehouse.findUnique({
        where: { id: user.defaultWarehouseId },
      });
    }

    // 2. Fallback to system default warehouse (isDefault === true)
    if (!defaultWh) {
      defaultWh = await prisma.warehouse.findFirst({
        where: { storeId: store.id, isDefault: true },
      });
    }

    // 3. Fallback to first available warehouse
    if (!defaultWh) {
      defaultWh = await prisma.warehouse.findFirst({
        where: { storeId: store.id },
      });
    }

    // 4. Create default warehouse if none exist
    if (!defaultWh) {
      defaultWh = await prisma.warehouse.create({
        data: {
          storeId: store.id,
          code: "WH-MAIN",
          name: "Main Central Store",
          type: "Main Store",
          isDefault: true,
          status: "Active",
        },
      });
    }

    return NextResponse.json({
      warehouse: {
        id: defaultWh.id,
        code: defaultWh.code || `WH-${defaultWh.id.substring(0, 4).toUpperCase()}`,
        name: defaultWh.name,
        type: defaultWh.type || "Main Store",
        isDefault: defaultWh.isDefault,
        status: defaultWh.status,
      },
      userDefaultWarehouseId: user?.defaultWarehouseId || defaultWh.id,
    });
  } catch (error: any) {
    console.error("GET /api/warehouses/default error:", error);
    return NextResponse.json({ error: "Failed to fetch default warehouse" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const { warehouseId } = body;
    if (!warehouseId) {
      return NextResponse.json({ error: "Warehouse ID is required" }, { status: 400 });
    }

    const targetWh = await prisma.warehouse.findUnique({ where: { id: warehouseId } });
    if (!targetWh) {
      return NextResponse.json({ error: "Specified warehouse not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // Set target warehouse as system default, unset others
      await tx.warehouse.updateMany({
        where: { storeId: targetWh.storeId, isDefault: true },
        data: { isDefault: false },
      });

      await tx.warehouse.update({
        where: { id: warehouseId },
        data: { isDefault: true },
      });

      // Assign as personal default warehouse for authenticated user
      await tx.user.update({
        where: { id: user.id },
        data: { defaultWarehouseId: warehouseId },
      });

      await createAuditLog({
        userId: user.id,
        module: "Warehouse",
        action: "Default Warehouse Changed",
        description: `Default warehouse set to "${targetWh.name}" (Code: ${targetWh.code}) for user ${user.name}`,
        referenceId: targetWh.id,
        tx,
      });
    });

    return NextResponse.json({
      success: true,
      message: `Default warehouse successfully updated to "${targetWh.name}".`,
      warehouse: {
        id: targetWh.id,
        code: targetWh.code,
        name: targetWh.name,
        isDefault: true,
      },
    });
  } catch (error: any) {
    console.error("PUT /api/warehouses/default error:", error);
    return NextResponse.json({ error: "Failed to update default warehouse" }, { status: 500 });
  }
}
