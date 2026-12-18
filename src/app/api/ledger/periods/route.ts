import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const periodSchema = z.object({
  id: z.string().optional(),
  periodName: z.string().min(1, "Period name is required"),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  isLocked: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("ledger.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const periods = await (prisma as any).accountingPeriod.findMany({
      where: { storeId: store.id },
      orderBy: { startDate: "desc" },
    });

    return NextResponse.json(periods);
  } catch (error: any) {
    console.error("GET /api/ledger/periods error:", error);
    return NextResponse.json({ error: "Failed to fetch accounting periods" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("ledger.lock");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = periodSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;
    const sDate = new Date(data.startDate);
    const eDate = new Date(data.endDate);

    let period;
    if (data.id) {
      const existing = await (prisma as any).accountingPeriod.findUnique({ where: { id: data.id } });
      if (!existing) return NextResponse.json({ error: "Accounting period not found" }, { status: 404 });

      period = await prisma.$transaction(async (tx: any) => {
        const p = await tx.accountingPeriod.update({
          where: { id: data.id },
          data: {
            periodName: data.periodName.trim(),
            startDate: sDate,
            endDate: eDate,
            isLocked: data.isLocked,
            lockedBy: data.isLocked ? user.id : null,
            lockedAt: data.isLocked ? new Date() : null,
          },
        });

        await createAuditLog({
          userId: user.id,
          module: "Ledger",
          action: data.isLocked ? "Period Locked" : "Period Unlocked",
          description: `${data.isLocked ? "Locked" : "Unlocked"} accounting period "${p.periodName}" (${data.startDate} to ${data.endDate})`,
          referenceId: p.id,
          tx,
        });

        return p;
      });
    } else {
      period = await prisma.$transaction(async (tx: any) => {
        const p = await tx.accountingPeriod.create({
          data: {
            storeId: store.id,
            periodName: data.periodName.trim(),
            startDate: sDate,
            endDate: eDate,
            isLocked: data.isLocked,
            lockedBy: data.isLocked ? user.id : null,
            lockedAt: data.isLocked ? new Date() : null,
          },
        });

        await createAuditLog({
          userId: user.id,
          module: "Ledger",
          action: "Period Created",
          description: `Created accounting period "${p.periodName}" (${data.startDate} to ${data.endDate})`,
          referenceId: p.id,
          tx,
        });

        return p;
      });
    }

    return NextResponse.json(period);
  } catch (error: any) {
    console.error("POST /api/ledger/periods error:", error);
    return NextResponse.json({ error: "Failed to save accounting period" }, { status: 500 });
  }
}
