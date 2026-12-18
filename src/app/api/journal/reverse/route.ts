import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const reverseSchema = z.object({
  journalId: z.string().min(1, "Journal ID is required"),
  reason: z.string().min(1, "Reversal reason is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.reverse");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = reverseSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { journalId, reason } = validation.data;

    const originalJournal = await prisma.journalEntry.findUnique({
      where: { id: journalId },
      include: { lines: true },
    });

    if (!originalJournal) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

    if (originalJournal.status !== "Approved") {
      return NextResponse.json({ error: `Only Approved journals can be reversed.` }, { status: 400 });
    }

    const reversalJournalNo = `REV-${originalJournal.journalNumber}`;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create reversing journal entry with inverted debits/credits
      const reversingLines = originalJournal.lines.map((l) => ({
        accountId: l.accountId,
        accountCode: l.accountCode,
        accountName: l.accountName,
        description: `Reversal of #${originalJournal.journalNumber}: ${reason}`,
        debit: Number(l.credit),
        credit: Number(l.debit),
      }));

      const reversingJournal = await tx.journalEntry.create({
        data: {
          storeId: originalJournal.storeId,
          journalNumber: reversalJournalNo,
          journalType: "Reversal Journal",
          journalDate: new Date(),
          referenceNumber: originalJournal.journalNumber,
          description: `Reversal of #${originalJournal.journalNumber} (Reason: ${reason})`,
          totalDebit: Number(originalJournal.totalCredit),
          totalCredit: Number(originalJournal.totalDebit),
          status: "Approved",
          createdBy: user.id,
          approvedBy: user.id,
          approvedAt: new Date(),
          postingDate: new Date(),
          lines: { create: reversingLines },
        },
      });

      // 2. Post reversing lines to General Ledger automatically
      await postVoucherTransaction({
        storeId: originalJournal.storeId,
        userId: user.id,
        voucherNumber: reversalJournalNo,
        voucherType: "Reversal Journal",
        referenceType: "Reversal",
        referenceId: originalJournal.id,
        transactionDate: new Date(),
        description: `Reversal of #${originalJournal.journalNumber} (${reason})`,
        lines: reversingLines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.debit,
          credit: l.credit,
          description: l.description,
        })),
        tx,
      });

      // 3. Mark original journal as Reversed
      await tx.journalEntry.update({
        where: { id: journalId },
        data: {
          status: "Reversed",
          reversedBy: user.id,
          reversedAt: new Date(),
          reversalReason: reason,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Journal",
        action: "Reversed",
        description: `Reversed journal #${originalJournal.journalNumber} via reversing journal #${reversalJournalNo}`,
        referenceId: originalJournal.id,
        tx,
      });

      return reversingJournal;
    });

    return NextResponse.json({
      success: true,
      message: `Journal #${originalJournal.journalNumber} reversed successfully by #${reversalJournalNo}.`,
      reversingJournal: result,
    });
  } catch (error: any) {
    console.error("POST /api/journal/reverse error:", error);
    return NextResponse.json({ error: error.message || "Failed to reverse journal entry" }, { status: 500 });
  }
}
