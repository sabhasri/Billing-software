import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const productId = body.productId;
    if (!productId) return NextResponse.json({ error: "Product ID is required" }, { status: 400 });

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

    await createAuditLog({
      userId: user.id,
      module: "Products",
      action: "Barcode Downloaded",
      description: `Downloaded barcode image for product "${product.name}" (SKU: ${product.sku})`,
      referenceId: product.id,
    });

    const activeBarcode = product.manufacturerBarcode || product.internalBarcode || product.barcode || product.sku;

    return NextResponse.json({
      success: true,
      downloadUrl: `/api/products/barcode/${product.id}`,
      barcode: activeBarcode,
      sku: product.sku,
      productName: product.name,
    });
  } catch (error: any) {
    console.error("POST /api/barcodes/download error:", error);
    return NextResponse.json({ error: "Failed to download barcode" }, { status: 500 });
  }
}
