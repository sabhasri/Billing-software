import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const reverseSchema = z.object({
  voucherNumber: z.string().min(1, "Voucher number is required"),
  reason: z.string().min(1, "Reversal reason is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("ledger.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = reverseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { voucherNumber, reason } = validation.data;

    const originalEntries = await (prisma as any).ledgerEntry.findMany({
      where: { storeId: store.id, voucherNumber: voucherNumber.trim(), status: "Posted" },
    });

    if (originalEntries.length === 0) {
      return NextResponse.json({ error: `Voucher #${voucherNumber} not found or already reversed.` }, { status: 404 });
    }

    const reversalVoucherNo = `REV-${voucherNumber.trim()}`;

    const reversedResult = await prisma.$transaction(async (tx: any) => {
      // Invert debits and credits for reversal
      const reversalLines = originalEntries.map((e: any) => ({
        accountCode: e.accountCode,
        debit: Number(e.credit),
        credit: Number(e.debit),
        description: `Reversal of #${voucherNumber}: ${reason}`,
      }));

      const createdReversalEntries = await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: reversalVoucherNo,
        voucherType: "Reversal Voucher",
        referenceType: "Reversal",
        referenceId: voucherNumber.trim(),
        transactionDate: new Date(),
        description: `Reversal of #${voucherNumber} (Reason: ${reason})`,
        lines: reversalLines,
        tx,
      });

      // Mark original entries as reversed
      await tx.ledgerEntry.updateMany({
        where: { storeId: store.id, voucherNumber: voucherNumber.trim() },
        data: { isReversed: true, status: "Reversed" },
      });

      await createAuditLog({
        userId: user.id,
        module: "Ledger",
        action: "Entry Reversed",
        description: `Reversed voucher #${voucherNumber} (Reversal Voucher #${reversalVoucherNo}, Reason: ${reason})`,
        referenceId: voucherNumber,
        tx,
      });

      return createdReversalEntries;
    });

    return NextResponse.json({
      success: true,
      message: `Voucher #${voucherNumber} reversed successfully by #${reversalVoucherNo}.`,
      reversalEntries: reversedResult,
    });
  } catch (error: any) {
    console.error("POST /api/ledger/reverse error:", error);
    return NextResponse.json({ error: error.message || "Failed to reverse voucher" }, { status: 500 });
  }
}
