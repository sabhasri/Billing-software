import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { z } from "zod";

const reminderSchema = z.object({
  receivableId: z.string().min(1, "Receivable ID is required"),
  channel: z.enum(["In-App", "Email", "SMS", "WhatsApp"]).default("In-App"),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.remind");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = reminderSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed" }, { status: 400 });
    }

    const { receivableId, channel, notes } = validation.data;

    const receivable = await prisma.customerReceivable.findUnique({
      where: { id: receivableId },
      include: { customer: true },
    });

    if (!receivable) return NextResponse.json({ error: "Receivable not found" }, { status: 404 });

    const updated = await prisma.$transaction(async (tx) => {
      const rec = await tx.customerReceivable.update({
        where: { id: receivableId },
        data: {
          lastReminderDate: new Date(),
          collectionStatus: "Reminder Sent",
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Receivable",
        action: "Reminder Sent",
        description: `Sent payment reminder via ${channel} for Invoice #${receivable.invoiceNumber} to ${receivable.customer.name}`,
        referenceId: receivable.id,
        tx,
      });

      return rec;
    });

    return NextResponse.json({
      success: true,
      message: `Payment reminder sent successfully via ${channel} to ${receivable.customer.name}.`,
      receivable: updated,
    });
  } catch (error: any) {
    console.error("POST /api/receivables/reminder error:", error);
    return NextResponse.json({ error: "Failed to send payment reminder" }, { status: 500 });
  }
}
