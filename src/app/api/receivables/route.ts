import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("receivables.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";
    const customerId = searchParams.get("customerId");
    const agingBucket = searchParams.get("aging");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { invoiceNumber: { contains: search, mode: "insensitive" } },
        { customer: { name: { contains: search, mode: "insensitive" } } },
        { customer: { phone: { contains: search, mode: "insensitive" } } },
      ];
    }

    if (status !== "All") where.status = status;
    if (customerId && customerId !== "All") where.customerId = customerId;

    if (startDate || endDate) {
      where.invoiceDate = {};
      if (startDate) where.invoiceDate.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        where.invoiceDate.lte = eDate;
      }
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const [receivables, totalCount, allStoreReceivables, todayPayments] = await Promise.all([
      prisma.customerReceivable.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, phone: true, creditLimit: true, outstandingCredit: true } },
          allocations: { include: { payment: true } },
        },
        orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.customerReceivable.count({ where }),
      prisma.customerReceivable.findMany({
        where: { storeId: store.id },
        select: { invoiceAmount: true, amountPaid: true, amountOutstanding: true, status: true, dueDate: true },
      }),
      prisma.customerPayment.aggregate({
        where: { storeId: store.id, paymentDate: { gte: todayStart } },
        _sum: { amount: true },
      }),
    ]);

    let totalReceivables = 0;
    let totalOverdue = 0;
    let outstandingTotal = 0;
    let badDebtTotal = 0;
    let openCount = 0;

    for (const r of allStoreReceivables) {
      const invAmt = Number(r.invoiceAmount);
      const outAmt = Number(r.amountOutstanding);
      totalReceivables += invAmt;
      outstandingTotal += outAmt;

      if (r.status === "Written Off") badDebtTotal += outAmt;
      if (r.status === "Open" || r.status === "Partially Paid" || r.status === "Overdue") openCount++;

      if ((r.status === "Open" || r.status === "Partially Paid" || r.status === "Overdue") && new Date(r.dueDate) < now) {
        totalOverdue += outAmt;
      }
    }

    const mapped = receivables.map((r) => {
      const invAmt = Number(r.invoiceAmount);
      const paidAmt = Number(r.amountPaid);
      const outAmt = Number(r.amountOutstanding);
      const due = new Date(r.dueDate);
      const diffTime = Math.max(0, Math.floor((now.getTime() - due.getTime()) / (1000 * 60 * 60 * 24)));
      const isOverdue = outAmt > 0 && due < now;

      let calculatedStatus = r.status;
      if (outAmt <= 0) calculatedStatus = "Paid";
      else if (isOverdue && r.status !== "Written Off") calculatedStatus = "Overdue";

      return {
        id: r.id,
        customerId: r.customerId,
        customerName: r.customer.name,
        customerPhone: r.customer.phone || "—",
        invoiceId: r.invoiceId,
        invoiceNumber: r.invoiceNumber,
        invoiceDate: r.invoiceDate.toISOString().split("T")[0],
        dueDate: r.dueDate.toISOString().split("T")[0],
        creditTerms: r.creditTerms,
        invoiceAmount: invAmt,
        amountPaid: paidAmt,
        amountOutstanding: outAmt,
        currency: r.currency,
        status: calculatedStatus,
        agingDays: diffTime,
        lastPaymentDate: r.lastPaymentDate ? r.lastPaymentDate.toISOString().split("T")[0] : null,
        lastReminderDate: r.lastReminderDate ? r.lastReminderDate.toISOString().split("T")[0] : null,
        collectionStatus: r.collectionStatus,
        notes: r.notes || "",
      };
    });

    // Client-side aging bucket filter if requested
    let filteredMapped = mapped;
    if (agingBucket && agingBucket !== "All") {
      filteredMapped = mapped.filter((r) => {
        if (agingBucket === "Current") return r.agingDays === 0;
        if (agingBucket === "1-30") return r.agingDays >= 1 && r.agingDays <= 30;
        if (agingBucket === "31-60") return r.agingDays >= 31 && r.agingDays <= 60;
        if (agingBucket === "61-90") return r.agingDays >= 61 && r.agingDays <= 90;
        if (agingBucket === "91-180") return r.agingDays >= 91 && r.agingDays <= 180;
        if (agingBucket === "180+") return r.agingDays > 180;
        return true;
      });
    }

    return NextResponse.json({
      summary: {
        totalReceivables: Number(totalReceivables.toFixed(2)),
        totalOverdue: Number(totalOverdue.toFixed(2)),
        todaysCollections: Number((todayPayments._sum.amount ? Number(todayPayments._sum.amount) : 0).toFixed(2)),
        outstandingTotal: Number(outstandingTotal.toFixed(2)),
        badDebtTotal: Number(badDebtTotal.toFixed(2)),
        openCount,
      },
      receivables: filteredMapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/receivables error:", error);
    return NextResponse.json({ error: "Failed to fetch Accounts Receivable" }, { status: 500 });
  }
}
