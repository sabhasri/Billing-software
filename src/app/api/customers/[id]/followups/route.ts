import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const followupSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional().nullable(),
  type: z.enum(["Call", "Meeting", "Email", "WhatsApp", "Payment Reminder"]).default("Call"),
  followupDate: z.string().min(1, "Follow-up date is required"),
  status: z.enum(["Pending", "Completed", "Cancelled"]).default("Pending"),
  outcome: z.string().optional().nullable(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { id } = await params;
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || "All";

    const where: any = { customerId: id };
    if (status !== "All") {
      where.status = status;
    }

    const followups = await prisma.customerFollowup.findMany({
      where,
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { followupDate: "asc" },
    });

    const mapped = followups.map((f) => ({
      id: f.id,
      storeId: f.storeId,
      customerId: f.customerId,
      createdById: f.createdById,
      createdByName: f.createdBy?.name || "System User",
      title: f.title,
      description: f.description || "",
      type: f.type,
      followupDate: f.followupDate.toISOString(),
      status: f.status,
      outcome: f.outcome || "",
      completedAt: f.completedAt ? f.completedAt.toISOString() : null,
      createdAt: f.createdAt.toISOString(),
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Customer Followups error:", error);
    return NextResponse.json({ error: "Failed to fetch customer follow-ups" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = followupSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { title, description, type, followupDate, status, outcome } = validation.data;

    const followup = await prisma.customerFollowup.create({
      data: {
        storeId: customer.storeId,
        customerId: id,
        createdById: user.id,
        title,
        description: description || null,
        type,
        followupDate: new Date(followupDate),
        status,
        outcome: outcome || null,
        completedAt: status === "Completed" ? new Date() : null,
      },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Customer CRM",
      action: "Follow-up Created",
      description: `Created ${type} follow-up "${title}" for customer "${customer.name}"`,
      referenceId: followup.id,
    });

    return NextResponse.json(
      {
        id: followup.id,
        storeId: followup.storeId,
        customerId: followup.customerId,
        createdById: followup.createdById,
        createdByName: followup.createdBy?.name || user.name,
        title: followup.title,
        description: followup.description || "",
        type: followup.type,
        followupDate: followup.followupDate.toISOString(),
        status: followup.status,
        outcome: followup.outcome || "",
        completedAt: followup.completedAt ? followup.completedAt.toISOString() : null,
        createdAt: followup.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Customer Followup error:", error);
    return NextResponse.json({ error: "Failed to create customer follow-up" }, { status: 500 });
  }
}
