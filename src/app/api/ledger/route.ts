import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("ledger.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const voucherType = searchParams.get("voucherType") || "All";
    const accountId = searchParams.get("accountId");
    const warehouseId = searchParams.get("warehouseId");
    const customerId = searchParams.get("customerId");
    const supplierId = searchParams.get("supplierId");
    const status = searchParams.get("status") || "All";
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "100", 10);
    const skip = (page - 1) * limit;

    const where: any = { storeId: store.id };

    if (search) {
      where.OR = [
        { voucherNumber: { contains: search, mode: "insensitive" } },
        { accountCode: { contains: search, mode: "insensitive" } },
        { accountName: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    if (voucherType !== "All") where.voucherType = voucherType;
    if (accountId && accountId !== "All") where.accountId = accountId;
    if (warehouseId && warehouseId !== "All") where.warehouseId = warehouseId;
    if (customerId && customerId !== "All") where.customerId = customerId;
    if (supplierId && supplierId !== "All") where.supplierId = supplierId;
    if (status !== "All") where.status = status;

    if (startDate || endDate) {
      where.transactionDate = {};
      if (startDate) where.transactionDate.gte = new Date(startDate);
      if (endDate) {
        const eDate = new Date(endDate);
        eDate.setHours(23, 59, 59, 999);
        where.transactionDate.lte = eDate;
      }
    }

    const [entries, totalCount, allMatching] = await Promise.all([
      prisma.ledgerEntry.findMany({
        where,
        include: {
          account: { select: { accountCode: true, accountName: true, accountType: true } },
          user: { select: { name: true, email: true } },
        },
        orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
        skip,
        take: limit,
      }),
      prisma.ledgerEntry.count({ where }),
      prisma.ledgerEntry.findMany({
        where,
        select: { debit: true, credit: true },
      }),
    ]);

    let totalDebits = 0;
    let totalCredits = 0;

    for (const item of allMatching) {
      totalDebits += Number(item.debit);
      totalCredits += Number(item.credit);
    }

    const mapped = entries.map((e) => ({
      id: e.id,
      voucherNumber: e.voucherNumber,
      voucherType: e.voucherType,
      referenceType: e.referenceType,
      referenceId: e.referenceId,
      transactionDate: e.transactionDate.toISOString().split("T")[0],
      postingDate: e.postingDate.toISOString(),
      accountId: e.accountId,
      accountCode: e.accountCode,
      accountName: e.accountName,
      accountType: e.account.accountType,
      debit: Number(e.debit),
      credit: Number(e.credit),
      balance: Number(e.balance),
      currency: e.currency,
      description: e.description || "",
      warehouseId: e.warehouseId,
      customerId: e.customerId,
      supplierId: e.supplierId,
      userName: e.user ? e.user.name : "System",
      status: e.status,
      isReversed: e.isReversed,
    }));

    return NextResponse.json({
      summary: {
        entryCount: totalCount,
        totalDebits: Number(totalDebits.toFixed(2)),
        totalCredits: Number(totalCredits.toFixed(2)),
        netBalance: Number((totalDebits - totalCredits).toFixed(2)),
      },
      entries: mapped,
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
    });
  } catch (error: any) {
    console.error("GET /api/ledger error:", error);
    return NextResponse.json({ error: "Failed to fetch General Ledger entries" }, { status: 500 });
  }
}
