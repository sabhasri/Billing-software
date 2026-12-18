import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const rejectSchema = z.object({
  journalId: z.string().min(1, "Journal ID is required"),
  reason: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.approve");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = rejectSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { journalId, reason } = validation.data;

    const journal = await prisma.journalEntry.findUnique({ where: { id: journalId } });
    if (!journal) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

    if (journal.status === "Approved") {
      return NextResponse.json({ error: "Approved journals cannot be rejected. Use reversal instead." }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const je = await tx.journalEntry.update({
        where: { id: journalId },
        data: {
          status: "Rejected",
          notes: reason ? `Rejected Reason: ${reason}` : journal.notes,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Journal",
        action: "Rejected",
        description: `Rejected journal entry #${je.journalNumber} (${reason || "No reason specified"})`,
        referenceId: je.id,
        tx,
      });

      return je;
    });

    return NextResponse.json({ success: true, message: `Journal #${updated.journalNumber} rejected.`, journal: updated });
  } catch (error: any) {
    console.error("POST /api/journal/reject error:", error);
    return NextResponse.json({ error: "Failed to reject journal" }, { status: 500 });
  }
}
