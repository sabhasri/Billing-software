import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";

const groupCreateSchema = z.object({
  name: z.string().min(1, "Group name is required"),
  description: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).default("Active"),
});

async function getDefaultStore() {
  let store = await prisma.store.findFirst();
  if (!store) {
    store = await prisma.store.create({
      data: {
        name: "BillMaster Enterprise POS",
        address: "Sector 5, Rohini, Delhi",
        phone: "+91 98765 43210",
        email: "billing@billmaster.com",
      },
    });
  }
  return store;
}

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("customers.view");
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";

    const store = await getDefaultStore();
    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }
    if (status !== "All") where.status = status;

    const groups = await prisma.customerGroup.findMany({
      where,
      include: {
        customers: {
          select: {
            id: true,
            outstandingCredit: true,
            sales: { select: { total: true } },
            customerPayments: { select: { amount: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped = groups.map((g) => {
      let totalSales = 0;
      let totalPayments = 0;
      let outstandingCredit = 0;

      g.customers.forEach((c) => {
        outstandingCredit += Number(c.outstandingCredit || 0);
        c.sales.forEach((s) => {
          totalSales += Number(s.total || 0);
        });
        c.customerPayments.forEach((p) => {
          totalPayments += Number(p.amount || 0);
        });
      });

      return {
        id: g.id,
        storeId: g.storeId,
        name: g.name,
        description: g.description || "",
        status: g.status,
        customerCount: g.customers.length,
        totalSales,
        totalPayments,
        outstandingCredit,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
      };
    });

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Customer Groups error:", error);
    return NextResponse.json({ error: "Failed to fetch customer groups" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied = await requirePermission("customers.create");
    if (denied) return denied;

    const body = await req.json();
    const validation = groupCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, description, status } = validation.data;
    const store = await getDefaultStore();

    // Check duplicate group name within the same store
    const existing = await prisma.customerGroup.findFirst({
      where: {
        storeId: store.id,
        name: { equals: name.trim(), mode: "insensitive" },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: `Customer group with name '${name.trim()}' already exists.` },
        { status: 409 }
      );
    }

    const group = await prisma.customerGroup.create({
      data: {
        storeId: store.id,
        name: name.trim(),
        description: description?.trim() || null,
        status,
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Customers",
      action: "Customer Group Create",
      description: `Created customer group "${group.name}"`,
      referenceId: group.id,
    });

    return NextResponse.json(
      {
        id: group.id,
        storeId: group.storeId,
        name: group.name,
        description: group.description || "",
        status: group.status,
        customerCount: 0,
        totalSales: 0,
        totalPayments: 0,
        outstandingCredit: 0,
        createdAt: group.createdAt,
        updatedAt: group.updatedAt,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Customer Group error:", error);
    return NextResponse.json({ error: "Failed to create customer group" }, { status: 500 });
  }
}
