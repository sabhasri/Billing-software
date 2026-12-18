import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const commSchema = z.object({
  channel: z.enum(["WhatsApp", "Email", "SMS", "Call", "In-Person"]).default("WhatsApp"),
  subject: z.string().optional().nullable(),
  message: z.string().min(1, "Message content is required"),
  status: z.enum(["Sent", "Scheduled", "Failed"]).default("Sent"),
  metadata: z.string().optional().nullable(),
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

    const communications = await prisma.customerCommunication.findMany({
      where: { customerId: id },
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped = communications.map((c) => ({
      id: c.id,
      storeId: c.storeId,
      customerId: c.customerId,
      createdById: c.createdById,
      createdByName: c.createdBy?.name || "System",
      channel: c.channel,
      subject: c.subject || "",
      message: c.message,
      status: c.status,
      metadata: c.metadata || "",
      createdAt: c.createdAt.toISOString(),
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Customer Communications error:", error);
    return NextResponse.json({ error: "Failed to fetch customer communications" }, { status: 500 });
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
    const validation = commSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { channel, subject, message, status, metadata } = validation.data;

    const comm = await prisma.customerCommunication.create({
      data: {
        storeId: customer.storeId,
        customerId: id,
        createdById: user.id,
        channel,
        subject: subject || null,
        message,
        status,
        metadata: metadata || null,
      },
      include: {
        createdBy: { select: { id: true, name: true } },
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Customer CRM",
      action: "Communication Logged",
      description: `Logged ${channel} communication to customer "${customer.name}"`,
      referenceId: comm.id,
    });

    return NextResponse.json(
      {
        id: comm.id,
        storeId: comm.storeId,
        customerId: comm.customerId,
        createdById: comm.createdById,
        createdByName: comm.createdBy?.name || user.name,
        channel: comm.channel,
        subject: comm.subject || "",
        message: comm.message,
        status: comm.status,
        metadata: comm.metadata || "",
        createdAt: comm.createdAt.toISOString(),
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Customer Communication error:", error);
    return NextResponse.json({ error: "Failed to record customer communication" }, { status: 500 });
  }
}
