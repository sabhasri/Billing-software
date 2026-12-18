import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const updateSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  type: z.enum(["Call", "Meeting", "Email", "WhatsApp", "Payment Reminder"]).optional(),
  followupDate: z.string().optional(),
  status: z.enum(["Pending", "Completed", "Cancelled"]).optional(),
  outcome: z.string().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; followupId: string }> }
) {
  try {
    const { id, followupId } = await params;
    const existing = await prisma.customerFollowup.findFirst({
      where: { id: followupId, customerId: id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Follow-up record not found" }, { status: 404 });
    }

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = updateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const d = validation.data;
    const isNowCompleted = d.status === "Completed" && existing.status !== "Completed";

    const updated = await prisma.customerFollowup.update({
      where: { id: followupId },
      data: {
        ...(d.title && { title: d.title }),
        ...(d.description !== undefined && { description: d.description }),
        ...(d.type && { type: d.type }),
        ...(d.followupDate && { followupDate: new Date(d.followupDate) }),
        ...(d.status && { status: d.status }),
        ...(d.outcome !== undefined && { outcome: d.outcome }),
        ...(isNowCompleted && { completedAt: new Date() }),
      },
      include: {
        createdBy: { select: { id: true, name: true } },
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Customer CRM",
      action: "Follow-up Updated",
      description: `Updated follow-up "${updated.title}" status to ${updated.status}`,
      referenceId: updated.id,
    });

    return NextResponse.json({
      id: updated.id,
      storeId: updated.storeId,
      customerId: updated.customerId,
      createdById: updated.createdById,
      createdByName: updated.createdBy?.name || user.name,
      title: updated.title,
      description: updated.description || "",
      type: updated.type,
      followupDate: updated.followupDate.toISOString(),
      status: updated.status,
      outcome: updated.outcome || "",
      completedAt: updated.completedAt ? updated.completedAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
    });
  } catch (error: any) {
    console.error("PATCH Customer Followup error:", error);
    return NextResponse.json({ error: "Failed to update follow-up record" }, { status: 500 });
  }
}
