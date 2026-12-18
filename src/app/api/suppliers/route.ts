import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/audit";
import { requirePermission } from "@/lib/permissions";

const supplierCreateSchema = z.object({
  name: z.string().min(1, "Supplier name is required"),
  phone: z.string().min(1, "Phone is required"),
  address: z.string().optional().nullable(),
  gstNumber: z.string().optional().nullable(),
  supplierType: z.enum(["Manufacturer", "Wholesaler", "Distributor", "Retailer"]).default("Wholesaler"),
  contactPerson: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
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
    const denied = await requirePermission("suppliers.view");
    if (denied) return denied;
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const type = searchParams.get("type") || "All";
    const status = searchParams.get("status") || "All";

    const store = await getDefaultStore();

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { name: { contains: search, mode: "insensitive" } },
        { phone: { contains: search, mode: "insensitive" } },
        { contactPerson: { contains: search, mode: "insensitive" } },
        { gstNumber: { contains: search, mode: "insensitive" } },
      ];
    }
    if (type !== "All") where.supplierType = type;
    if (status !== "All") where.status = status;

    const suppliers = await prisma.supplier.findMany({
      where,
      include: {
        _count: { select: { purchaseOrders: true } },
        purchaseInvoices: {
          where: { status: { not: "Cancelled" } },
          select: { grandTotal: true, invoiceDate: true, createdAt: true },
        },
        purchaseOrders: {
          orderBy: { createdAt: "desc" },
          take: 3,
          select: {
            id: true,
            poNumber: true,
            total: true,
            status: true,
            orderDate: true,
            items: {
              include: { product: { select: { name: true } } },
              take: 5,
            },
          },
        },
        ledger: {
          orderBy: { createdAt: "desc" },
          take: 10,
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const mapped = suppliers.map((s) => {
      const totalPurchases = s.purchaseInvoices.reduce((sum, inv) => sum + Number(inv.grandTotal), 0);
      const latestInvoiceDate = s.purchaseInvoices[0]?.invoiceDate;
      const latestPODate = s.purchaseOrders[0]?.orderDate;
      const lastPurchaseDate = latestInvoiceDate
        ? new Date(latestInvoiceDate).toISOString().split("T")[0]
        : latestPODate
        ? new Date(latestPODate).toISOString().split("T")[0]
        : s.joinedDate;

      return {
        id: s.id,
        storeId: s.storeId,
        name: s.name,
        phone: s.phone,
        address: s.address || "",
        gstNumber: s.gstNumber || "",
        supplierType: s.supplierType,
        contactPerson: s.contactPerson || "",
        email: s.email || "",
        outstandingPayable: Number(s.outstandingPayable),
        totalPurchases,
        lastPurchaseDate,
        status: s.status as "Active" | "Inactive",
        joinedDate: s.joinedDate,
        totalOrders: s._count.purchaseOrders,
        purchaseOrders: s.purchaseOrders.map((po) => ({
          id: po.id,
          poNumber: po.poNumber,
          total: Number(po.total),
          status: po.status,
          orderDate: po.orderDate,
          items: po.items.map((i) => ({
            productName: i.product.name,
            quantity: i.quantity,
            receivedQuantity: i.receivedQuantity,
          })),
        })),
        ledger: s.ledger.map((l) => ({
          id: l.id,
          supplierId: l.supplierId,
          date: l.date,
          referenceType: l.referenceType,
          referenceNo: l.referenceNo || "",
          description: l.description || "",
          debit: Number(l.debit),
          credit: Number(l.credit),
          balance: Number(l.balance),
        })),
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    });

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Suppliers error:", error);
    return NextResponse.json({ error: "Failed to fetch suppliers" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    const denied = await requirePermission("suppliers.create");
    if (denied) return denied;
    const body = await req.json();
    const validation = supplierCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, phone, address, gstNumber, supplierType, contactPerson, email, status } = validation.data;
    const store = await getDefaultStore();

    // Check duplicate phone within store
    const existing = await prisma.supplier.findFirst({
      where: { storeId: store.id, phone },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Supplier with phone '${phone}' already exists.` },
        { status: 400 }
      );
    }

    const supplier = await prisma.supplier.create({
      data: {
        storeId: store.id,
        name,
        phone,
        address: address || null,
        gstNumber: gstNumber || null,
        supplierType,
        contactPerson: contactPerson || null,
        email: email || null,
        status,
      },
    });

    await createAuditLog({
      userId: user.id,
      module: "Purchases",
      action: "Supplier Create",
      description: `Created supplier "${supplier.name}" (Type: ${supplier.supplierType})`,
      referenceId: supplier.id,
    });

    return NextResponse.json(
      {
        id: supplier.id,
        storeId: supplier.storeId,
        name: supplier.name,
        phone: supplier.phone,
        address: supplier.address || "",
        gstNumber: supplier.gstNumber || "",
        supplierType: supplier.supplierType,
        contactPerson: supplier.contactPerson || "",
        email: supplier.email || "",
        outstandingPayable: Number(supplier.outstandingPayable),
        status: supplier.status,
        joinedDate: supplier.joinedDate,
        totalOrders: 0,
        purchaseOrders: [],
        ledger: [],
        createdAt: supplier.createdAt,
        updatedAt: supplier.updatedAt,
      },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("POST Supplier error:", error);
    return NextResponse.json({ error: "Failed to create supplier" }, { status: 500 });
  }
}
