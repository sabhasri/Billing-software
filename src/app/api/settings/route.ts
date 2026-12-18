import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

const storeUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  businessType: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email().optional(),
  gstNumber: z.string().optional().nullable(),
  panNumber: z.string().optional().nullable(),
  currency: z.string().optional(),
  timezone: z.string().optional(),
  financialYearStart: z.string().optional(),
  logoBase64: z.string().optional().nullable(),
  // Additional app settings stored as key-value pairs
  settings: z.record(z.string(), z.string()).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;
    let store = await prisma.store.findFirst({
      include: {
        settings: true,
        warehouses: {
          where: { status: "Active" },
          select: { id: true, name: true, isDefault: true, location: true, managerName: true, phone: true, capacity: true, status: true },
        },
        users: {
          select: { id: true, name: true, email: true, status: true, createdAt: true, role: { select: { name: true } } },
        },
      },
    });

    if (!store) {
      // Create default store
      store = await prisma.store.create({
        data: {
          name: "BillMaster Enterprise POS",
          businessType: "Retail",
          address: "Sector 5, Rohini, Delhi",
          phone: "+91 98765 43210",
          email: "billing@billmaster.com",
          currency: "INR",
          timezone: "Asia/Kolkata",
          financialYearStart: "April",
        },
        include: {
          settings: true,
          warehouses: { where: { status: "Active" }, select: { id: true, name: true, isDefault: true, location: true, managerName: true, phone: true, capacity: true, status: true } },
          users: { select: { id: true, name: true, email: true, status: true, createdAt: true, role: { select: { name: true } } } },
        },
      });
    }

    // Convert settings array to key-value map
    const settingsMap: Record<string, string> = {};
    store.settings.forEach((s) => {
      settingsMap[s.key] = s.value;
    });

    return NextResponse.json({
      id: store.id,
      name: store.name,
      businessType: store.businessType,
      address: store.address,
      phone: store.phone,
      email: store.email,
      gstNumber: store.gstNumber || "",
      panNumber: store.panNumber || "",
      currency: store.currency,
      timezone: store.timezone,
      financialYearStart: store.financialYearStart,
      logoBase64: store.logoBase64 || null,
      createdAt: store.createdAt,
      updatedAt: store.updatedAt,
      settings: settingsMap,
      warehouses: store.warehouses,
      users: store.users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        status: u.status,
        role: u.role?.name || "Staff",
        createdAt: u.createdAt,
      })),
    });
  } catch (error: any) {
    console.error("GET Settings error:", error);
    return NextResponse.json({ error: "Failed to fetch settings" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const validation = storeUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    let store = await prisma.store.findFirst();
    if (!store) {
      return NextResponse.json({ error: "Store not configured" }, { status: 404 });
    }

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied2 = await requirePermission("settings.manage");
    if (denied2) return denied2;
    const { settings, ...storeData } = validation.data;

    const updated = await prisma.$transaction(async (tx) => {
      // Update store profile
      const updatedStore = await tx.store.update({
        where: { id: store!.id },
        data: {
          ...(storeData.name && { name: storeData.name }),
          ...(storeData.businessType && { businessType: storeData.businessType }),
          ...(storeData.address && { address: storeData.address }),
          ...(storeData.phone && { phone: storeData.phone }),
          ...(storeData.email && { email: storeData.email }),
          gstNumber: storeData.gstNumber ?? store!.gstNumber,
          panNumber: storeData.panNumber ?? store!.panNumber,
          ...(storeData.currency && { currency: storeData.currency }),
          ...(storeData.timezone && { timezone: storeData.timezone }),
          ...(storeData.financialYearStart && { financialYearStart: storeData.financialYearStart }),
          logoBase64: storeData.logoBase64 !== undefined ? storeData.logoBase64 : store!.logoBase64,
        },
      });

      // Upsert settings key-value pairs
      if (settings) {
        for (const [key, value] of Object.entries(settings)) {
          await tx.setting.upsert({
            where: { storeId_key: { storeId: store!.id, key } },
            create: { storeId: store!.id, key, value },
            update: { value },
          });
        }
      }

      // Log settings audit logs
      if (storeData.name || storeData.address || storeData.phone || storeData.email) {
        await createAuditLog({
          userId: user.id,
          module: "Settings",
          action: "Store Information Update",
          description: `Updated store info: ${storeData.name || store!.name}`,
          tx,
        });
      }
      if (storeData.gstNumber !== undefined && storeData.gstNumber !== store!.gstNumber) {
        await createAuditLog({
          userId: user.id,
          module: "Settings",
          action: "GST Update",
          description: `Updated GSTIN from '${store!.gstNumber || "N/A"}' to '${storeData.gstNumber || "N/A"}'`,
          tx,
        });
      }
      if (storeData.currency && storeData.currency !== store!.currency) {
        await createAuditLog({
          userId: user.id,
          module: "Settings",
          action: "Currency Update",
          description: `Updated base currency to '${storeData.currency}'`,
          tx,
        });
      }
      if (storeData.timezone && storeData.timezone !== store!.timezone) {
        await createAuditLog({
          userId: user.id,
          module: "Settings",
          action: "Timezone Update",
          description: `Updated timezone to '${storeData.timezone}'`,
          tx,
        });
      }

      return updatedStore;
    });

    return NextResponse.json({
      message: "Settings saved successfully",
      id: updated.id,
      name: updated.name,
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT Settings error:", error);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
