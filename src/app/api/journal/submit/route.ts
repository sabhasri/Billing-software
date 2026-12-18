import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const submitSchema = z.object({
  journalId: z.string().min(1, "Journal ID is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.submit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = submitSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { journalId } = validation.data;
    const journal = await prisma.journalEntry.findUnique({ where: { id: journalId } });
    if (!journal) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

    if (journal.status !== "Draft") {
      return NextResponse.json({ error: `Only Draft journals can be submitted for approval.` }, { status: 400 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const je = await tx.journalEntry.update({
        where: { id: journalId },
        data: { status: "Pending Approval" },
      });

      await createAuditLog({
        userId: user.id,
        module: "Journal",
        action: "Submitted",
        description: `Submitted journal entry #${je.journalNumber} for manager approval`,
        referenceId: je.id,
        tx,
      });

      return je;
    });

    return NextResponse.json({ success: true, message: `Journal #${updated.journalNumber} submitted for approval.`, journal: updated });
  } catch (error: any) {
    console.error("POST /api/journal/submit error:", error);
    return NextResponse.json({ error: "Failed to submit journal" }, { status: 500 });
  }
}
