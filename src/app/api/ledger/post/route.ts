import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const lineSchema = z.object({
  accountCode: z.string().min(1, "Account code is required"),
  debit: z.number().min(0).default(0),
  credit: z.number().min(0).default(0),
  description: z.string().optional(),
});

const postVoucherSchema = z.object({
  voucherNumber: z.string().optional(),
  voucherType: z.enum([
    "Journal",
    "Payment",
    "Receipt",
    "Expense Voucher",
    "Income Voucher",
    "Contra",
    "Credit Note",
    "Debit Note",
    "Opening Balance",
  ]).default("Journal"),
  transactionDate: z.string().optional(),
  warehouseId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  lines: z.array(lineSchema).min(2, "At least two lines (Debit and Credit) are required for double-entry posting"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("ledger.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = postVoucherSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const voucherNo = data.voucherNumber ? data.voucherNumber.trim() : `VOU-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const tDate = data.transactionDate ? new Date(data.transactionDate) : new Date();

    const entries = await prisma.$transaction(async (tx) => {
      const created = await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: voucherNo,
        voucherType: data.voucherType,
        referenceType: "Manual Voucher",
        referenceId: voucherNo,
        transactionDate: tDate,
        warehouseId: data.warehouseId || undefined,
        customerId: data.customerId || undefined,
        supplierId: data.supplierId || undefined,
        description: data.description || `${data.voucherType} Voucher #${voucherNo}`,
        lines: data.lines,
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Ledger",
        action: "Entry Created",
        description: `Posted ${data.voucherType} voucher #${voucherNo} with ${data.lines.length} lines`,
        referenceId: voucherNo,
        tx,
      });

      return created;
    });

    return NextResponse.json({
      success: true,
      message: `Voucher #${voucherNo} posted successfully to General Ledger.`,
      entries,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/ledger/post error:", error);
    return NextResponse.json({ error: error.message || "Failed to post voucher to General Ledger" }, { status: 400 });
  }
}
