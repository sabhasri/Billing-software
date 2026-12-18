import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const updateJournalSchema = z.object({
  journalType: z.string().optional(),
  referenceNumber: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("journal.view");
    if (denied) return denied;

    const { id } = await params;
    const journal = await prisma.journalEntry.findUnique({
      where: { id },
      include: {
        creator: { select: { id: true, name: true, email: true } },
        approver: { select: { id: true, name: true, email: true } },
        lines: {
          include: { account: { select: { id: true, accountCode: true, accountName: true, accountType: true } } },
        },
      },
    });

    if (!journal) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

    return NextResponse.json(journal);
  } catch (error: any) {
    console.error("GET /api/journal/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch journal entry" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("journal.edit");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.journalEntry.findUnique({ where: { id } });
    if (!existing) return NextResponse.json({ error: "Journal entry not found" }, { status: 404 });

    if (existing.status === "Approved" || existing.status === "Reversed") {
      return NextResponse.json({ error: `Approved or Reversed journals cannot be edited. Only reversal entries can modify approved journals.` }, { status: 400 });
    }

    const body = await req.json();
    const validation = updateJournalSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const updated = await prisma.$transaction(async (tx) => {
      const je = await tx.journalEntry.update({
        where: { id },
        data: {
          journalType: data.journalType || existing.journalType,
          referenceNumber: data.referenceNumber !== undefined ? data.referenceNumber : existing.referenceNumber,
          description: data.description !== undefined ? data.description : existing.description,
          notes: data.notes !== undefined ? data.notes : existing.notes,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Journal",
        action: "Journal Edited",
        description: `Updated draft details for journal #${je.journalNumber}`,
        referenceId: je.id,
        tx,
      });

      return je;
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("PUT /api/journal/:id error:", error);
    return NextResponse.json({ error: "Failed to update journal entry" }, { status: 500 });
  }
}
