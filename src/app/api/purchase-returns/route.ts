import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { PurchaseReturnEngine } from "@/lib/purchases/PurchaseReturnEngine";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = await prisma.store.findFirst();
    if (!store) return NextResponse.json({ success: true, data: [] });

    const { searchParams } = new URL(req.url);
    const supplierId = searchParams.get("supplierId") || "All";
    const warehouseId = searchParams.get("warehouseId") || "All";
    const status = searchParams.get("status") || "All";
    const returnReason = searchParams.get("returnReason") || "All";
    const startDate = searchParams.get("startDate") || "";
    const endDate = searchParams.get("endDate") || "";

    const where: any = { storeId: store.id };
    if (supplierId !== "All") where.supplierId = supplierId;
    if (warehouseId !== "All") where.warehouseId = warehouseId;
    if (status !== "All") where.status = status;
    if (returnReason !== "All") where.returnReason = returnReason;

    if (startDate || endDate) {
      where.returnDate = {};
      if (startDate) where.returnDate.gte = new Date(startDate);
      if (endDate) where.returnDate.lte = new Date(endDate);
    }

    const returns = await prisma.purchaseReturn.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        user: { select: { id: true, name: true } },
        purchaseInvoice: { select: { id: true, invoiceNumber: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
          },
        },
      },
    });

    const totalReturnAmount = returns.reduce((sum, r) => sum + Number(r.grandTotal), 0);
    const draftCount = returns.filter((r) => r.status === "Draft").length;
    const postedCount = returns.filter((r) => r.status === "Posted").length;
    const damagedCount = returns.filter((r) => r.returnReason === "Damaged Goods").length;

    return NextResponse.json({
      success: true,
      data: returns,
      summary: {
        totalCount: returns.length,
        totalAmount: Number(totalReturnAmount.toFixed(2)),
        draftCount,
        postedCount,
        damagedCount,
      },
    });
  } catch (error: any) {
    console.error("[GET /api/purchase-returns]:", error);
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
    if (!body.supplierId || !body.warehouseId) {
      return NextResponse.json({ error: "supplierId and warehouseId are required" }, { status: 400 });
    }
    if (!body.items || body.items.length === 0) {
      return NextResponse.json({ error: "At least one item is required for purchase return" }, { status: 400 });
    }

    const purchaseReturn = await PurchaseReturnEngine.createReturn({
      storeId: store.id,
      supplierId: body.supplierId,
      warehouseId: body.warehouseId,
      purchaseOrderId: body.purchaseOrderId || undefined,
      goodsReceiptId: body.goodsReceiptId || undefined,
      purchaseInvoiceId: body.purchaseInvoiceId || undefined,
      returnDate: body.returnDate ? new Date(body.returnDate) : new Date(),
      returnReason: body.returnReason || "Damaged Goods",
      remarks: body.remarks,
      status: body.status || "Posted",
      createdBy: user.id,
      items: body.items,
    });

    return NextResponse.json({
      success: true,
      data: purchaseReturn,
      message: `Purchase Return ${purchaseReturn?.returnNumber || ""} created successfully.`,
    });
  } catch (error: any) {
    console.error("[POST /api/purchase-returns]:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 400 });
  }
}
