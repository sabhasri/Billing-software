import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { SupplierPaymentEngine } from "@/lib/purchases/SupplierPaymentEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [] });

    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get("supplierId") || "All";
    const paymentMethod = searchParams.get("paymentMethod") || "All";
    const paymentStatus = searchParams.get("paymentStatus") || "All";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";

    const where: any = { storeId: store.id };
    if (supplierId !== "All") where.supplierId = supplierId;
    if (paymentMethod !== "All") where.paymentMethod = paymentMethod;
    if (paymentStatus !== "All") where.paymentStatus = paymentStatus;

    if (startDate || endDate) {
      where.paymentDate = {};
      if (startDate) where.paymentDate.gte = new Date(startDate);
      if (endDate) where.paymentDate.lte = new Date(endDate);
    }

    const payments = await prisma.supplierPayment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        bankAccount: { select: { id: true, accountName: true, bankName: true } },
        user: { select: { id: true, name: true } },
        allocations: {
          include: {
            payable: { select: { id: true, billNumber: true } },
            purchaseInvoice: { select: { id: true, invoiceNumber: true } },
          },
        },
      },
    });

    const totalPaymentsAmount = payments.reduce((sum, p) => sum + Number(p.totalAmount), 0);
    const todayStr = new Date().toISOString().split("T")[0];
    const todayPaymentsAmount = payments
      .filter((p) => p.paymentDate.toISOString().split("T")[0] === todayStr)
      .reduce((sum, p) => sum + Number(p.totalAmount), 0);

    return NextResponse.json({
      success: true,
      data: payments,
      summary: {
        totalCount: payments.length,
        totalAmount: Number(totalPaymentsAmount.toFixed(2)),
        todayAmount: Number(todayPaymentsAmount.toFixed(2)),
      },
    });
  } catch (error: any) {
    console.error("[GET /api/supplier-payments]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

    const body = await req.json();
    if (!body.supplierId) return NextResponse.json({ error: "supplierId is required" }, { status: 400 });
    if (!body.totalAmount || Number(body.totalAmount) <= 0) {
      return NextResponse.json({ error: "totalAmount must be greater than zero" }, { status: 400 });
    }

    const payment = await SupplierPaymentEngine.createPayment({
      storeId: store.id,
      supplierId: body.supplierId,
      paymentDate: body.paymentDate ? new Date(body.paymentDate) : new Date(),
      paymentMethod: body.paymentMethod || "Bank Transfer",
      paymentReference: body.paymentReference || body.referenceNumber,
      bankAccountId: body.bankAccountId || undefined,
      cashAccountId: body.cashAccountId || undefined,
      currency: body.currency || "INR",
      exchangeRate: body.exchangeRate ? Number(body.exchangeRate) : 1.0,
      totalAmount: Number(body.totalAmount),
      remarks: body.remarks,
      attachmentUrl: body.attachmentUrl,
      paidBy: user.id,
      status: body.status || "Posted",
      allocations: body.allocations || [],
    });

    return NextResponse.json({
      success: true,
      data: payment,
      message: `Supplier Payment ${payment.paymentNumber} created successfully.`,
    });
  } catch (error: any) {
    console.error("[POST /api/supplier-payments]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
