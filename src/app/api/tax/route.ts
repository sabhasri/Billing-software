import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const createTaxRateSchema = z.object({
  taxName: z.string().min(1, "Tax name is required"),
  taxCode: z.string().min(1, "Tax code is required"),
  percentage: z.number().min(0, "Percentage must be non-negative"),
  taxType: z.enum(["GST", "CGST", "SGST", "IGST", "CESS", "TDS", "TCS"]).default("GST"),
  country: z.string().default("India"),
  isDefault: z.boolean().default(false),
});

const DEFAULT_TAX_RATES = [
  { taxName: "GST 18%", taxCode: "GST-18", percentage: 18, taxType: "GST" },
  { taxName: "GST 12%", taxCode: "GST-12", percentage: 12, taxType: "GST" },
  { taxName: "GST 5%", taxCode: "GST-5", percentage: 5, taxType: "GST" },
  { taxName: "CGST 9%", taxCode: "CGST-9", percentage: 9, taxType: "CGST" },
  { taxName: "SGST 9%", taxCode: "SGST-9", percentage: 9, taxType: "SGST" },
  { taxName: "IGST 18%", taxCode: "IGST-18", percentage: 18, taxType: "IGST" },
];

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("taxes.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    let taxRates = await (prisma as any).taxRate.findMany({
      where: { storeId: store.id },
      orderBy: { percentage: "desc" },
    });

    if (taxRates.length === 0) {
      for (const t of DEFAULT_TAX_RATES) {
        await (prisma as any).taxRate.create({
          data: {
            storeId: store.id,
            taxName: t.taxName,
            taxCode: `${t.taxCode}-${store.id.slice(0, 4)}`,
            percentage: t.percentage,
            taxType: t.taxType,
          },
        });
      }
      taxRates = await (prisma as any).taxRate.findMany({
        where: { storeId: store.id },
        orderBy: { percentage: "desc" },
      });
    }

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [sales, purchases, expenses] = await Promise.all([
      prisma.sale.findMany({ where: { storeId: store.id, createdAt: { gte: monthStart } } }),
      prisma.purchaseOrder.findMany({ where: { warehouse: { storeId: store.id }, orderDate: { gte: monthStart } } }),
      (prisma as any).expense.findMany({ where: { storeId: store.id, expenseDate: { gte: monthStart }, status: "Approved" } }),
    ]);

    const outputGst = sales.reduce((acc, s) => acc + Number(s.cgst) + Number(s.sgst), 0);
    const inputGstPurchases = purchases.reduce((acc, p) => acc + Number(p.cgst) + Number(p.sgst), 0);
    const inputGstExpenses = expenses.reduce((acc: number, e: any) => acc + Number(e.taxAmount), 0);
    const totalInputGst = inputGstPurchases + inputGstExpenses;
    // BUG-017 fix (see docs/audit/BUG_AND_ERROR_REPORT.md): this used to floor a negative balance
    // (input GST exceeding output GST) to 0 via Math.max(0, ...), silently discarding a real
    // input-tax-credit carry-forward instead of surfacing it. netGstPayable is now the true
    // signed value (negative means a credit, not nothing owed), and inputCreditCarriedForward
    // is an explicit non-negative convenience field for a UI that wants to show "credit
    // available" without having to interpret a negative payable itself. No frontend currently
    // reads this endpoint, so there's nothing relying on the old floored-at-zero behavior.
    const netGstPayable = outputGst - totalInputGst;
    const inputCreditCarriedForward = Math.max(0, -netGstPayable);

    return NextResponse.json({
      summary: {
        outputGst: Number(outputGst.toFixed(2)),
        inputGst: Number(totalInputGst.toFixed(2)),
        netGstPayable: Number(netGstPayable.toFixed(2)),
        inputCreditCarriedForward: Number(inputCreditCarriedForward.toFixed(2)),
      },
      taxRates: taxRates.map((t: any) => ({
        id: t.id,
        taxName: t.taxName,
        taxCode: t.taxCode,
        percentage: Number(t.percentage),
        taxType: t.taxType,
        isDefault: t.isDefault,
      })),
    });
  } catch (error: any) {
    console.error("GET /api/tax error:", error);
    return NextResponse.json({ error: "Failed to fetch tax rates & summary" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("taxes.manage");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createTaxRateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const data = validation.data;

    const createdTax = await prisma.$transaction(async (tx: any) => {
      const taxRate = await tx.taxRate.create({
        data: {
          storeId: store.id,
          taxName: data.taxName.trim(),
          taxCode: data.taxCode.trim().toUpperCase(),
          percentage: data.percentage,
          taxType: data.taxType,
          country: data.country,
          isDefault: data.isDefault,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Tax Management",
        action: "Tax Rate Created",
        description: `Created tax rate "${taxRate.taxName}" (${taxRate.percentage}%)`,
        referenceId: taxRate.id,
        tx,
      });

      return taxRate;
    });

    return NextResponse.json(createdTax, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/tax error:", error);
    return NextResponse.json({ error: error.message || "Failed to create tax rate" }, { status: 400 });
  }
}
