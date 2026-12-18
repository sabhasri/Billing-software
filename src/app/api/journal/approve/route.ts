import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const approveSchema = z.object({
  journalId: z.string().min(1, "Journal ID is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.approve");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = approveSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { journalId } = validation.data;

    const journal = await prisma.journalEntry.findUnique({
      where: { id: journalId },
      include: { lines: true },
    });

    if (!journal) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

    if (journal.status === "Approved") {
      return NextResponse.json({ error: `Journal #${journal.journalNumber} is already approved.` }, { status: 400 });
    }

    const approvedJournal = await prisma.$transaction(async (tx) => {
      // 1. Post to General Ledger automatically
      const voucherLines = journal.lines.map((l) => ({
        accountCode: l.accountCode,
        debit: Number(l.debit),
        credit: Number(l.credit),
        description: l.description || journal.description || `Journal #${journal.journalNumber}`,
      }));

      await postVoucherTransaction({
        storeId: journal.storeId,
        userId: user.id,
        voucherNumber: journal.journalNumber,
        voucherType: journal.journalType,
        referenceType: "Journal Entry",
        referenceId: journal.id,
        transactionDate: journal.journalDate,
        description: journal.description || `Approved Journal #${journal.journalNumber}`,
        lines: voucherLines,
        tx,
      });

      // 2. Mark Journal as Approved
      const je = await tx.journalEntry.update({
        where: { id: journalId },
        data: {
          status: "Approved",
          approvedBy: user.id,
          approvedAt: new Date(),
          postingDate: new Date(),
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Journal",
        action: "Approved",
        description: `Approved journal entry #${je.journalNumber} and posted to General Ledger`,
        referenceId: je.id,
        tx,
      });

      return je;
    });

    return NextResponse.json({
      success: true,
      message: `Journal #${approvedJournal.journalNumber} approved and posted automatically to General Ledger.`,
      journal: approvedJournal,
    });
  } catch (error: any) {
    console.error("POST /api/journal/approve error:", error);
    return NextResponse.json({ error: error.message || "Failed to approve journal entry" }, { status: 400 });
  }
}
