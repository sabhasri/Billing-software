import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { SalesReturnEngine } from "@/lib/sales/SalesReturnEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [] });

    const { searchParams } = new URL(req.url);
    const customerId = searchParams.get("customerId") || "All";
    const saleId = searchParams.get("saleId") || "All";
    const status = searchParams.get("status") || "All";
    const returnReason = searchParams.get("returnReason") || "All";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";

    const where: any = { storeId: store.id };
    if (customerId !== "All") where.customerId = customerId;
    if (saleId !== "All") where.saleId = saleId;
    if (status !== "All") where.status = status;
    if (returnReason !== "All") where.returnReason = returnReason;

    if (startDate || endDate) {
      where.returnDate = {};
      if (startDate) where.returnDate.gte = new Date(startDate);
      if (endDate) where.returnDate.lte = new Date(endDate);
    }

    const returns = await prisma.salesReturn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        customer: { select: { id: true, name: true, phone: true, customerCode: true } },
        sale: { select: { id: true, invoiceNumber: true, paymentMode: true, total: true } },
        warehouse: { select: { id: true, name: true } },
        user: { select: { id: true, name: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    const totalReturnAmount = returns.reduce((sum, r) => sum + Number(r.grandTotal), 0);
    const draftCount = returns.filter((r) => r.status === "Draft").length;
    const postedCount = returns.filter((r) => r.status === "Posted" || r.status === "Approved").length;

    return NextResponse.json({
      success: true,
      data: returns,
      summary: {
        totalCount: returns.length,
        totalAmount: Number(totalReturnAmount.toFixed(2)),
        draftCount,
        postedCount,
      },
    });
  } catch (error: any) {
    console.error("[GET /api/sales-returns]:", error);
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

    if (!body.saleId) {
      return NextResponse.json({ error: "saleId is required" }, { status: 400 });
    }
    if (!body.items || body.items.length === 0) {
      return NextResponse.json({ error: "At least one item is required for sales return" }, { status: 400 });
    }

    const salesReturn = await SalesReturnEngine.createReturn({
      storeId: store.id,
      saleId: body.saleId,
      warehouseId: body.warehouseId || undefined,
      returnReason: body.returnReason || "Customer Return",
      refundMethod: body.refundMethod || "Cash",
      remarks: body.remarks,
      status: body.status || "Posted",
      createdBy: user.id,
      items: body.items,
    });

    return NextResponse.json({
      success: true,
      data: salesReturn,
      message: `Sales Return ${salesReturn?.returnNumber || ""} created successfully.`,
    });
  } catch (error: any) {
    console.error("[POST /api/sales-returns]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
