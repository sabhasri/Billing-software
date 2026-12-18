import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";

const customerCreateSchema = z.object({
  customerCode: z.string().optional().nullable(),
  groupId: z.string().optional().nullable(),
  name: z.string().min(1, "Customer name is required"),
  phone: z.string().optional().nullable(),
  altPhone: z.string().optional().nullable(),
  email: z.string().email("Invalid email format").or(z.string().length(0)).optional().nullable(),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  pincode: z.string().optional().nullable(),
  gstNumber: z.string().optional().nullable(),
  customerType: z.string().default("Retail"),
  creditLimit: z.number().min(0, "Credit limit cannot be negative").default(0),
  openingBalance: z.number().min(0, "Opening balance cannot be negative").default(0),
  status: z.enum(["Active", "Inactive"]).default("Active"),
  notes: z.string().optional().nullable(),
  preferredInvoiceDelivery: z.enum(["WHATSAPP", "SMS", "EMAIL", "ASK_EVERY_TIME"]).default("ASK_EVERY_TIME"),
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
    const type = searchParams.get("type") || "All";
    const status = searchParams.get("status") || "All";
    const groupId = searchParams.get("groupId") || "All";

    const store = await getDefaultStore();

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { customerCode: { contains: search, mode: "insensitive" } },
        { gstNumber: { contains: search, mode: "insensitive" } },
        { email: { contains: search, mode: "insensitive" } },
      ];
    }
    if (type !== "All") where.customerType = type;
    if (status !== "All") where.status = status;
    if (groupId !== "All") {
      where.groupId = groupId === "none" ? null : groupId;
    }

    const customers = await prisma.customer.findMany({
      where,
      include: {
        group: { select: { id: true, name: true } },
        _count: { select: { sales: true } },
        sales: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { total: true, createdAt: true, invoiceNumber: true },
        },
        ledger: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped = customers.map((c) => ({
      id: c.id,
      storeId: c.storeId,
      groupId: c.groupId,
      group: c.group ? { id: c.group.id, name: c.group.name } : null,
      customerCode: c.customerCode || `CUST-${c.id.slice(0, 5).toUpperCase()}`,
      name: c.name,
      phone: c.phone || "",
      altPhone: c.altPhone || "",
      email: c.email || "",
      address: c.address || "",
      city: c.city || "",
      state: c.state || "",
      pincode: c.pincode || "",
      gstNumber: c.gstNumber || "",
      customerType: c.customerType,
      creditLimit: Number(c.creditLimit),
      outstandingCredit: Number(c.outstandingCredit),
      status: c.status as "Active" | "Inactive",
      notes: c.notes || "",
      joinedDate: c.joinedDate,
      totalOrders: c._count.sales,
      lastPurchase: c.sales[0]
        ? {
            amount: Number(c.sales[0].total),
            date: c.sales[0].createdAt,
            invoiceNumber: c.sales[0].invoiceNumber,
          }
        : null,
      ledger: c.ledger.map((l) => ({
        id: l.id,
        date: l.date,
        referenceType: l.referenceType,
        referenceNo: l.referenceNo || "",
        description: l.description || "",
        debit: Number(l.debit),
        credit: Number(l.credit),
        balance: Number(l.balance),
      })),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Customers error:", error);
    return NextResponse.json({ error: "Failed to fetch customers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied = await requirePermission("customers.create");
    if (denied) return denied;

    const body = await req.json();
    const validation = customerCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const {
      customerCode,
      groupId,
      name,
      phone,
      altPhone,
      email,
      address,
      city,
      state,
      pincode,
      gstNumber,
      customerType,
      creditLimit,
      openingBalance,
      status,
      notes,
    } = validation.data;

    const store = await getDefaultStore();

    // Check duplicate phone within store
    if (phone && phone.trim() !== "") {
      const existingPhone = await prisma.customer.findFirst({
        where: { storeId: store.id, phone: phone.trim() },
      });
      if (existingPhone) {
        return NextResponse.json(
          { error: `Customer with phone '${phone.trim()}' already exists.` },
          { status: 400 }
        );
      }
    }

    // Check duplicate email within store
    if (email && email.trim() !== "") {
      const existingEmail = await prisma.customer.findFirst({
        where: { storeId: store.id, email: email.trim() },
      });
      if (existingEmail) {
        return NextResponse.json(
          { error: `Customer with email '${email.trim()}' already exists.` },
          { status: 400 }
        );
      }
    }

    // Check valid group ID if provided
    let validGroupId = null;
    if (groupId) {
      const g = await prisma.customerGroup.findFirst({
        where: { id: groupId, storeId: store.id },
      });
      if (!g) {
        return NextResponse.json({ error: "Invalid customer group ID" }, { status: 400 });
      }
      validGroupId = g.id;
    }

    // Check / Auto-generate Customer Code
    let finalCode = customerCode?.trim();
    if (!finalCode) {
      const count = await prisma.customer.count({ where: { storeId: store.id } });
      finalCode = `CUST-${String(count + 1).padStart(5, "0")}`;
    } else {
      const existingCode = await prisma.customer.findFirst({
        where: { storeId: store.id, customerCode: finalCode },
      });
      if (existingCode) {
        return NextResponse.json(
          { error: `Customer with code '${finalCode}' already exists.` },
          { status: 400 }
        );
      }
    }

    const customer = await prisma.customer.create({
      data: {
        storeId: store.id,
        groupId: validGroupId,
        customerCode: finalCode,
        name,
        phone: phone || null,
        altPhone: altPhone || null,
        email: email || null,
        address: address || null,
        city: city || null,
        state: state || null,
        pincode: pincode || null,
        gstNumber: gstNumber || null,
        customerType,
        creditLimit,
        outstandingCredit: openingBalance,
        status,
        notes: notes || null,
      },
      include: {
        group: { select: { id: true, name: true } },
      },
    });

    // Create Initial Opening Balance Ledger Entry if > 0
    if (openingBalance > 0) {
      await prisma.customerLedger.create({
        data: {
          customerId: customer.id,
          referenceType: "Opening Balance",
          referenceNo: finalCode,
          description: "Initial Customer Opening Balance",
          debit: openingBalance,
          credit: 0,
          balance: openingBalance,
        },
      });
    }

    await createAuditLog({
      userId: user.id,
      module: "Customers",
      action: "Customer Create",
      description: `Created customer "${customer.name}" (${finalCode})`,
      referenceId: customer.id,
    });

    return NextResponse.json(
      {
        id: customer.id,
        storeId: customer.storeId,
        groupId: customer.groupId,
        group: customer.group ? { id: customer.group.id, name: customer.group.name } : null,
        customerCode: customer.customerCode,
        name: customer.name,
        phone: customer.phone || "",
        altPhone: customer.altPhone || "",
        email: customer.email || "",
        address: customer.address || "",
        city: customer.city || "",
        state: customer.state || "",
        pincode: customer.pincode || "",
        gstNumber: customer.gstNumber || "",
        customerType: customer.customerType,
        creditLimit: Number(customer.creditLimit),
        outstandingCredit: Number(customer.outstandingCredit),
        status: customer.status,
        notes: customer.notes || "",
        joinedDate: customer.joinedDate,
        totalOrders: 0,
        lastPurchase: null,
        ledger: [],
        createdAt: customer.createdAt,
        updatedAt: customer.updatedAt,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Customer error:", error);
    return NextResponse.json({ error: "Failed to create customer" }, { status: 500 });
  }
}
