import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/auth";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const overrideSchema = z.object({
  email: z.string().email("Enter the Admin's email"),
  password: z.string().min(1, "Enter the Admin's password"),
  reason: z.string().trim().min(1, "Enter a reason").max(500),
  customerId: z.string().min(1),
  amount: z.number().positive(),
});

const wrongDetails = () =>
  NextResponse.json({ error: "Wrong Admin email or password." }, { status: 403 });

/**
 * Lets an Admin approve one credit sale that goes over the customer's limit.
 * It only checks the Admin's details. It never signs anyone in, so the cashier stays signed in.
 */
export async function POST(req: NextRequest) {
  try {
    const cashier = await getCurrentUser();
    if (!cashier) return NextResponse.json({ error: "Please sign in" }, { status: 401 });

    const validation = overrideSchema.safeParse(await req.json());
    if (!validation.success) {
      return NextResponse.json({ error: validation.error.issues[0]?.message || "Invalid request" }, { status: 400 });
    }
    const { email, password, reason, customerId, amount } = validation.data;

    const approver = await prisma.user.findFirst({
      where: { email: { equals: email.trim(), mode: "insensitive" } },
      include: { role: true },
    });
    if (!approver || approver.status !== "Active") return wrongDetails();

    if (approver.lockoutUntil && approver.lockoutUntil > new Date()) {
      return NextResponse.json({ error: "This account is locked. Try again later." }, { status: 423 });
    }

    if (!(await verifyPassword(password, approver.passwordHash))) {
      // Same lockout rule as the sign-in page, so passwords cannot be guessed here.
      const failed = (approver.failedLoginAttempts || 0) + 1;
      await prisma.user.update({
        where: { id: approver.id },
        data: {
          failedLoginAttempts: failed,
          ...(failed >= 5 && { lockoutUntil: new Date(Date.now() + 15 * 60 * 1000) }),
        },
      });
      return wrongDetails();
    }

    if (approver.role?.name !== "Admin") {
      return NextResponse.json({ error: "Only an Admin can approve this sale." }, { status: 403 });
    }

    const customer = await prisma.customer.findUnique({ where: { id: customerId }, select: { name: true } });
    if (!customer) return NextResponse.json({ error: "Customer not found." }, { status: 404 });

    if (approver.failedLoginAttempts > 0 || approver.lockoutUntil) {
      await prisma.user.update({
        where: { id: approver.id },
        data: { failedLoginAttempts: 0, lockoutUntil: null },
      });
    }

    await createAuditLog({
      userId: approver.id,
      module: "Sales",
      action: "Credit Override Approved",
      description: `${approver.name} approved a credit sale of ₹${amount.toFixed(2)} over the limit for ${customer.name}. Cashier: ${cashier.name}. Reason: ${reason}`,
      referenceId: customerId,
    });

    return NextResponse.json({ success: true, approvedBy: approver.name });
  } catch (error: any) {
    console.error("[POST /api/sales/credit-override]:", error);
    return NextResponse.json({ error: "Could not check the Admin details." }, { status: 500 });
  }
}
