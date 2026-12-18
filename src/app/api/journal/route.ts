import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const journalLineSchema = z.object({
  accountId: z.string().min(1, "Account is required"),
  description: z.string().optional().nullable(),
  debit: z.number().min(0).default(0),
  credit: z.number().min(0).default(0),
  costCenterId: z.string().optional().nullable(),
  warehouseId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
});

const createJournalSchema = z.object({
  journalType: z.string().default("Manual Journal"),
  journalDate: z.string().optional(),
  referenceNumber: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  attachments: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  submitForApproval: z.boolean().default(false),
  lines: z.array(journalLineSchema).min(2, "At least two lines are required for a journal entry"),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";
    const type = searchParams.get("type") || "All";
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { journalNumber: { contains: search, mode: "insensitive" } },
        { referenceNumber: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    if (status !== "All") where.status = status;
    if (type !== "All") where.journalType = type;

    if (startDate || endDate) {
      where.journalDate = {};
      if (startDate) where.journalDate.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        where.journalDate.lte = eDate;
      }
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [journals, totalCount, allStoreJournals] = await Promise.all([
      prisma.journalEntry.findMany({
        where,
        include: {
          creator: { select: { name: true, email: true } },
          approver: { select: { name: true } },
          lines: {
            include: { account: { select: { accountCode: true, accountName: true } } },
          },
        },
        orderBy: [{ journalDate: "desc" }, { createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.journalEntry.count({ where }),
      prisma.journalEntry.findMany({
        where: { storeId: store.id },
        select: { status: true, totalDebit: true, journalDate: true },
      }),
    ]);

    let draftCount = 0;
    let pendingCount = 0;
    let approvedCount = 0;
    let rejectedCount = 0;
    let reversedCount = 0;
    let todayCount = 0;
    let monthlyJournalValue = 0;

    for (const j of allStoreJournals) {
      if (j.status === "Draft") draftCount++;
      if (j.status === "Pending Approval") pendingCount++;
      if (j.status === "Approved") approvedCount++;
      if (j.status === "Rejected") rejectedCount++;
      if (j.status === "Reversed") reversedCount++;

      if (new Date(j.journalDate) >= todayStart) todayCount++;
      monthlyJournalValue += Number(j.totalDebit);
    }

    const mapped = journals.map((j) => ({
      id: j.id,
      journalNumber: j.journalNumber,
      journalType: j.journalType,
      journalDate: j.journalDate.toISOString().split("T")[0],
      referenceNumber: j.referenceNumber || "—",
      description: j.description || "",
      status: j.status,
      totalDebit: Number(j.totalDebit),
      totalCredit: Number(j.totalCredit),
      createdByName: j.creator ? j.creator.name : "System",
      approvedByName: j.approver ? j.approver.name : null,
      approvedAt: j.approvedAt ? j.approvedAt.toISOString() : null,
      lineCount: j.lines.length,
      lines: j.lines.map((l) => ({
        id: l.id,
        accountId: l.accountId,
        accountCode: l.accountCode,
        accountName: l.accountName,
        description: l.description || "",
        debit: Number(l.debit),
        credit: Number(l.credit),
      })),
    }));

    return NextResponse.json({
      summary: {
        totalJournals: allStoreJournals.length,
        draftCount,
        pendingCount,
        approvedCount,
        rejectedCount,
        reversedCount,
        todayCount,
        monthlyJournalValue: Number(monthlyJournalValue.toFixed(2)),
      },
      journals: mapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/journal error:", error);
    return NextResponse.json({ error: "Failed to fetch journal entries" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("journal.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createJournalSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    // Double Entry Check
    let totalDebit = 0;
    let totalCredit = 0;

    const resolvedLines: any[] = [];
    for (const l of data.lines) {
      if (l.debit < 0 || l.credit < 0) {
        return NextResponse.json({ error: "Debit and Credit amounts cannot be negative." }, { status: 400 });
      }

      const acc = await prisma.account.findUnique({ where: { id: l.accountId } });
      if (!acc) return NextResponse.json({ error: `Account with ID ${l.accountId} not found.` }, { status: 404 });

      totalDebit += l.debit;
      totalCredit += l.credit;

      resolvedLines.push({
        accountId: acc.id,
        accountCode: acc.accountCode,
        accountName: acc.accountName,
        description: l.description ? l.description.trim() : null,
        debit: l.debit,
        credit: l.credit,
        warehouseId: l.warehouseId || null,
        customerId: l.customerId || null,
        supplierId: l.supplierId || null,
      });
    }

    const debitRounded = Number(totalDebit.toFixed(2));
    const creditRounded = Number(totalCredit.toFixed(2));

    if (debitRounded !== creditRounded) {
      return NextResponse.json(
        { error: `Double-Entry Unbalanced Error: Total Debit (${debitRounded}) does not equal Total Credit (${creditRounded}).` },
        { status: 400 }
      );
    }

    // Auto-generate JE-2026-000001 series
    const year = new Date().getFullYear();
    const count = await prisma.journalEntry.count({ where: { storeId: store.id } });
    const journalNumber = `JE-${year}-${String(count + 1).padStart(6, "0")}`;

    const initialStatus = data.submitForApproval ? "Pending Approval" : "Draft";

    const createdJournal = await prisma.$transaction(async (tx) => {
      const je = await tx.journalEntry.create({
        data: {
          storeId: store.id,
          journalNumber,
          journalType: data.journalType,
          journalDate: data.journalDate ? new Date(data.journalDate) : new Date(),
          referenceNumber: data.referenceNumber ? data.referenceNumber.trim() : null,
          description: data.description ? data.description.trim() : null,
          attachments: data.attachments ? data.attachments.trim() : null,
          notes: data.notes ? data.notes.trim() : null,
          totalDebit: debitRounded,
          totalCredit: creditRounded,
          status: initialStatus,
          createdBy: user.id,
          lines: {
            create: resolvedLines,
          },
        },
        include: { lines: true },
      });

      await createAuditLog({
        userId: user.id,
        module: "Journal",
        action: "Journal Created",
        description: `Created journal entry #${je.journalNumber} (${je.journalType}, Status: ${initialStatus})`,
        referenceId: je.id,
        tx,
      });

      return je;
    });

    return NextResponse.json(createdJournal, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/journal error:", error);
    return NextResponse.json({ error: "Failed to create journal entry" }, { status: 500 });
  }
}
