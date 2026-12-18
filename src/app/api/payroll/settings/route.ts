import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const taxSlabSchema = z.object({
  upTo: z.number().nullable(),
  tax: z.number().min(0),
});

const settingsSchema = z.object({
  pfEnabled: z.boolean(),
  pfEmployeeRate: z.number().min(0).max(100),
  pfEmployerRate: z.number().min(0).max(100),
  esiEnabled: z.boolean(),
  esiEmployeeRate: z.number().min(0).max(100),
  esiThreshold: z.number().min(0),
  professionalTaxSlabs: z.array(taxSlabSchema).default([]),
  tdsEnabled: z.boolean(),
  tdsDefaultRate: z.number().min(0).max(100),
});

const DEFAULTS = {
  pfEnabled: true,
  pfEmployeeRate: 12,
  pfEmployerRate: 12,
  esiEnabled: false,
  esiEmployeeRate: 0.75,
  esiThreshold: 21000,
  professionalTaxSlabs: [] as Array<{ upTo: number | null; tax: number }>,
  tdsEnabled: false,
  tdsDefaultRate: 0,
};

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("payroll.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const settings = await prisma.payrollSettings.findUnique({ where: { storeId: store.id } });
    if (!settings) {
      return NextResponse.json({ ...DEFAULTS });
    }

    return NextResponse.json({
      pfEnabled: settings.pfEnabled,
      pfEmployeeRate: Number(settings.pfEmployeeRate),
      pfEmployerRate: Number(settings.pfEmployerRate),
      esiEnabled: settings.esiEnabled,
      esiEmployeeRate: Number(settings.esiEmployeeRate),
      esiThreshold: Number(settings.esiThreshold),
      professionalTaxSlabs: settings.professionalTaxSlabs || [],
      tdsEnabled: settings.tdsEnabled,
      tdsDefaultRate: Number(settings.tdsDefaultRate),
    });
  } catch (error: any) {
    console.error("GET /api/payroll/settings error:", error);
    return NextResponse.json({ error: "Failed to fetch payroll settings" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const denied = await requirePermission("payroll.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = settingsSchema.safeParse(body);
    if (!validation.success) {
      const fieldErrors = validation.error.flatten().fieldErrors;
      const firstErrMsg = Object.values(fieldErrors).flat()[0] || "Validation failed";
      return NextResponse.json({ error: firstErrMsg }, { status: 400 });
    }

    const data = validation.data;

    const updated = await prisma.payrollSettings.upsert({
      where: { storeId: store.id },
      update: { ...data, professionalTaxSlabs: data.professionalTaxSlabs as any },
      create: { storeId: store.id, ...data, professionalTaxSlabs: data.professionalTaxSlabs as any },
    });

    await createAuditLog({
      userId: user.id,
      module: "Payroll",
      action: "Payroll Settings Updated",
      description: `Updated statutory payroll rates (PF ${data.pfEnabled ? "enabled" : "disabled"}, ESI ${data.esiEnabled ? "enabled" : "disabled"}, TDS ${data.tdsEnabled ? "enabled" : "disabled"})`,
      referenceId: updated.id,
    });

    return NextResponse.json({
      success: true,
      message: "Payroll settings updated.",
      settings: {
        pfEnabled: updated.pfEnabled,
        pfEmployeeRate: Number(updated.pfEmployeeRate),
        pfEmployerRate: Number(updated.pfEmployerRate),
        esiEnabled: updated.esiEnabled,
        esiEmployeeRate: Number(updated.esiEmployeeRate),
        esiThreshold: Number(updated.esiThreshold),
        professionalTaxSlabs: updated.professionalTaxSlabs || [],
        tdsEnabled: updated.tdsEnabled,
        tdsDefaultRate: Number(updated.tdsDefaultRate),
      },
    });
  } catch (error: any) {
    console.error("PUT /api/payroll/settings error:", error);
    return NextResponse.json({ error: "Failed to update payroll settings" }, { status: 500 });
  }
}
