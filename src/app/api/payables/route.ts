import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const createPayableSchema = z.object({
  supplierId: z.string().min(1, "Supplier is required"),
  billNumber: z.string().min(1, "Bill number is required"),
  billDate: z.string().optional(),
  creditTerms: z.string().default("30 Days"),
  billAmount: z.number().positive("Bill amount must be greater than zero"),
  notes: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("payables.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";
    const supplierId = searchParams.get("supplierId");
    const agingBucket = searchParams.get("aging");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { billNumber: { contains: search, mode: "insensitive" } },
        { supplier: { name: { contains: search, mode: "insensitive" } } },
        { supplier: { phone: { contains: search, mode: "insensitive" } } },
      ];
    }

    if (status !== "All") where.status = status;
    if (supplierId && supplierId !== "All") where.supplierId = supplierId;

    if (startDate || endDate) {
      where.billDate = {};
      if (startDate) where.billDate.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        where.billDate.lte = eDate;
      }
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [payables, totalCount, allStorePayables, todayPayments] = await Promise.all([
      prisma.supplierPayable.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, phone: true, outstandingPayable: true } },
          allocations: { include: { payment: true } },
        },
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.supplierPayable.count({ where }),
      prisma.supplierPayable.findMany({
        where: { storeId: store.id },
        select: { billAmount: true, amountPaid: true, amountOutstanding: true, status: true, dueDate: true },
      }),
      prisma.supplierPayment.aggregate({
        where: { storeId: store.id, paymentDate: { gte: todayStart } },
        _sum: { amount: true },
      }),
    ]);

    let totalPayables = 0;
    let totalOverdue = 0;
    let outstandingTotal = 0;
    let openCount = 0;

    for (const p of allStorePayables) {
      const bAmt = Number(p.billAmount);
      const outAmt = Number(p.amountOutstanding);
      totalPayables += bAmt;
      outstandingTotal += outAmt;

      if (p.status === "Open" || p.status === "Partially Paid" || p.status === "Overdue") openCount++;

      if ((p.status === "Open" || p.status === "Partially Paid" || p.status === "Overdue") && new Date(p.dueDate) < now) {
        totalOverdue += outAmt;
      }
    }

    const mapped = payables.map((p) => {
      const bAmt = Number(p.billAmount);
      const paidAmt = Number(p.amountPaid);
      const outAmt = Number(p.amountOutstanding);
      const due = new Date(p.dueDate);
      const diffTime = Math.max(0, Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));
      const isOverdue = outAmt > 0 && due < now;

      let calculatedStatus = p.status;
      if (outAmt <= 0) calculatedStatus = "Paid";
      else if (isOverdue) calculatedStatus = "Overdue";

      return {
        id: p.id,
        supplierId: p.supplierId,
        supplierName: p.supplier.name,
        supplierPhone: p.supplier.phone || "—",
        purchaseId: p.purchaseId,
        billNumber: p.billNumber,
        billDate: p.billDate.toISOString().split("T")[0],
        dueDate: p.dueDate.toISOString().split("T")[0],
        creditTerms: p.creditTerms,
        billAmount: bAmt,
        amountPaid: paidAmt,
        amountOutstanding: outAmt,
        currency: p.currency,
        status: calculatedStatus,
        agingDays: diffTime,
        lastPaymentDate: p.lastPaymentDate ? p.lastPaymentDate.toISOString().split("T")[0] : null,
        notes: p.notes || "",
      };
    });

    let filteredMapped = mapped;
    if (agingBucket && agingBucket !== "All") {
      filteredMapped = mapped.filter((p) => {
        if (agingBucket === "Current") return p.agingDays === 0;
        if (agingBucket === "1-30") return p.agingDays >= 1 && p.agingDays <= 30;
        if (agingBucket === "31-60") return p.agingDays >= 31 && p.agingDays <= 60;
        if (agingBucket === "61-90") return p.agingDays >= 61 && p.agingDays <= 90;
        if (agingBucket === "91-180") return p.agingDays >= 91 && p.agingDays <= 180;
        if (agingBucket === "180+") return p.agingDays > 180;
        return true;
      });
    }

    return NextResponse.json({
      summary: {
        totalPayables: Number(totalPayables.toFixed(2)),
        totalOverdue: Number(totalOverdue.toFixed(2)),
        todaysPayments: Number((todayPayments._sum.amount ? Number(todayPayments._sum.amount) : 0).toFixed(2)),
        outstandingTotal: Number(outstandingTotal.toFixed(2)),
        openCount,
      },
      payables: filteredMapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/payables error:", error);
    return NextResponse.json({ error: "Failed to fetch Accounts Payable" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("payables.create");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = createPayableSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const supplier = await prisma.supplier.findUnique({ where: { id: data.supplierId } });
    if (!supplier) return NextResponse.json({ error: "Supplier not found" }, { status: 404 });

    const bDate = data.billDate ? new Date(data.billDate) : new Date();
    const daysTerm = parseInt(data.creditTerms.replace(/\D/g, "") || "30", 10);
    const dDate = new Date(bDate);
    dDate.setDate(dDate.getDate() + daysTerm);

    const createdPayable = await prisma.$transaction(async (tx) => {
      const payable = await tx.supplierPayable.create({
        data: {
          storeId: store.id,
          supplierId: supplier.id,
          billNumber: data.billNumber.trim(),
          billDate: bDate,
          dueDate: dDate,
          creditTerms: data.creditTerms,
          billAmount: data.billAmount,
          amountPaid: 0,
          amountOutstanding: data.billAmount,
          status: "Open",
          notes: data.notes ? data.notes.trim() : null,
        },
      });

      // Update supplier outstanding payable
      await tx.supplier.update({
        where: { id: supplier.id },
        data: { outstandingPayable: { increment: data.billAmount } },
      });

      // Automatic GL Posting: Debit 1200/5000 Inventory/Purchase Expense, Credit 2000 Accounts Payable
      let invAssetAcc = await tx.account.findFirst({
        where: { storeId: store.id, accountCode: "1200" },
      });
      if (!invAssetAcc) {
        invAssetAcc = await tx.account.findFirst({
          where: { storeId: store.id, accountCode: "5000" },
        });
      }

      const debitCode = invAssetAcc ? invAssetAcc.accountCode : "5000";

      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: data.billNumber.trim(),
        voucherType: "Purchase Invoice",
        referenceType: "Supplier Payable",
        referenceId: payable.id,
        transactionDate: bDate,
        supplierId: supplier.id,
        description: `Purchase Bill #${data.billNumber.trim()} from ${supplier.name}`,
        lines: [
          { accountCode: debitCode, debit: data.billAmount, credit: 0, description: `Debit ${debitCode} Inventory/Purchase Expense` },
          { accountCode: "2000", debit: 0, credit: data.billAmount, description: `Credit 2000 Accounts Payable` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Accounts Payable",
        action: "Bill Created",
        description: `Created supplier bill #${data.billNumber.trim()} of ₹${data.billAmount.toFixed(2)} for ${supplier.name}`,
        referenceId: payable.id,
        tx,
      });

      return payable;
    });

    return NextResponse.json(createdPayable, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/payables error:", error);
    return NextResponse.json({ error: "Failed to create supplier payable" }, { status: 500 });
  }
}
