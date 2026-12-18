import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";

const groupUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { id } = await params;
    const group = await prisma.customerGroup.findUnique({
      where: { id },
      include: {
        customers: {
          select: {
            id: true,
            customerCode: true,
            name: true,
            phone: true,
            email: true,
            customerType: true,
            creditLimit: true,
            outstandingCredit: true,
            status: true,
            sales: { select: { total: true } },
            customerPayments: { select: { amount: true } },
          },
          orderBy: { name: "asc" },
        },
      },
    });

    if (!group) {
      return NextResponse.json({ error: "Customer group not found" }, { status: 404 });
    }

    let totalSales = 0;
    let totalPayments = 0;
    let outstandingCredit = 0;

    const mappedCustomers = group.customers.map((c) => {
      let custSales = 0;
      let custPayments = 0;

      c.sales.forEach((s) => {
        custSales += Number(s.total || 0);
      });
      c.customerPayments.forEach((p) => {
        custPayments += Number(p.amount || 0);
      });

      totalSales += custSales;
      totalPayments += custPayments;
      outstandingCredit += Number(c.outstandingCredit || 0);

      return {
        id: c.id,
        customerCode: c.customerCode || `CUST-${c.id.slice(0, 5).toUpperCase()}`,
        name: c.name,
        phone: c.phone || "",
        email: c.email || "",
        customerType: c.customerType,
        creditLimit: Number(c.creditLimit),
        outstandingCredit: Number(c.outstandingCredit),
        totalSales: custSales,
        totalPayments: custPayments,
        status: c.status,
      };
    });

    return NextResponse.json({
      id: group.id,
      storeId: group.storeId,
      name: group.name,
      description: group.description || "",
      status: group.status,
      customerCount: group.customers.length,
      totalSales,
      totalPayments,
      outstandingCredit,
      customers: mappedCustomers,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,
    });
  } catch (error: any) {
    console.error("GET Customer Group [id] error:", error);
    return NextResponse.json({ error: "Failed to fetch customer group" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const body = await req.json();
    const validation = groupUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const existing = await prisma.customerGroup.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Customer group not found" }, { status: 404 });
    }

    const { name, description, status } = validation.data;

    // Check duplicate group name if name is changing
    if (name && name.trim().toLowerCase() !== existing.name.toLowerCase()) {
      const duplicate = await prisma.customerGroup.findFirst({
        where: {
          storeId: existing.storeId,
          name: { equals: name.trim(), mode: "insensitive" },
          id: { not: id },
        },
      });

      if (duplicate) {
        return NextResponse.json(
          { error: `Customer group with name '${name.trim()}' already exists.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.customerGroup.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(description !== undefined && { description: description?.trim() || null }),
        ...(status && { status }),
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Customers",
      action: "Customer Group Update",
      description: `Updated customer group "${updated.name}"`,
      referenceId: updated.id,
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      description: updated.description || "",
      status: updated.status,
      updatedAt: updated.updatedAt,
    });
  } catch (error: any) {
    console.error("PUT Customer Group error:", error);
    return NextResponse.json({ error: "Failed to update customer group" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.customerGroup.findUnique({
      where: { id },
      include: { _count: { select: { customers: true } } },
    });

    if (!existing) {
      return NextResponse.json({ error: "Customer group not found" }, { status: 404 });
    }

    // Unassign member customers atomically without deleting customers
    if (existing._count.customers > 0) {
      await prisma.customer.updateMany({
        where: { groupId: id },
        data: { groupId: null },
      });
    }

    await prisma.customerGroup.delete({ where: { id } });

    await createAuditLog({
      userId: user.id,
      module: "Customers",
      action: "Customer Group Delete",
      description: `Deleted customer group "${existing.name}" (Unassigned ${existing._count.customers} customers)`,
      referenceId: id,
    });

    return NextResponse.json({
      message: `Customer group '${existing.name}' deleted successfully`,
    });
  } catch (error: any) {
    console.error("DELETE Customer Group error:", error);
    return NextResponse.json({ error: "Failed to delete customer group" }, { status: 500 });
  }
}
