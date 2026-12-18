import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("products.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const productId = body.productId;
    if (!productId) return NextResponse.json({ error: "Product ID is required" }, { status: 400 });

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    await prisma.product.update({
      where: { id: productId },
      data: { lastPrintedAt: new Date() },
    });

    await createAuditLog({
      userId: user.id,
      module: "Products",
      action: "Barcode Printed",
      description: `Printed barcode labels for product "${product.name}" (SKU: ${product.sku})`,
      referenceId: product.id,
    });

    const activeBarcode = product.manufacturerBarcode || product.internalBarcode || product.barcode || product.sku;

    return NextResponse.json({
      success: true,
      message: `Barcode label print job initiated.`,
      labelData: {
        productId: product.id,
        name: product.name,
        sku: product.sku,
        barcode: activeBarcode,
        barcodeSource: product.manufacturerBarcode ? "Manufacturer" : "BillMaster",
        barcodeType: product.barcodeType || "Code128",
        price: Number(product.sellingPrice),
        mrp: Number(product.mrp || product.sellingPrice),
        printedAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error("POST /api/barcodes/print error:", error);
    return NextResponse.json({ error: "Failed to print barcode label" }, { status: 500 });
  }
}
