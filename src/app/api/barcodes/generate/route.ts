import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const generateSchema = z.object({
  productId: z.string().min(1, "Product ID is required"),
  barcodeType: z
    .enum(["EAN13", "EAN8", "UPC-A", "UPC-E", "Code128", "Code39", "ITF", "Codabar", "QR"])
    .default("Code128"),
  customBarcode: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("products.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = generateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { productId, barcodeType, customBarcode } = validation.data;

    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    // Generate unique internal barcode if not supplied
    let internalBarcode = customBarcode ? customBarcode.trim() : "";
    if (!internalBarcode) {
      if (barcodeType === "EAN13") {
        const randDigits = Math.floor(100000000 + Math.random() * 900000000).toString();
        internalBarcode = `890${randDigits}`; // India EAN13 prefix
      } else {
        internalBarcode = `BM-${Date.now().toString().slice(-6)}${Math.floor(100 + Math.random() * 900)}`;
      }
    }

    // Generate QR Code Payload
    const qrPayload = JSON.stringify({
      id: product.id,
      sku: product.sku,
      name: product.name,
      price: Number(product.sellingPrice),
      barcode: internalBarcode,
    });

    const updatedProduct = await prisma.$transaction(async (tx) => {
      const prod = await tx.product.update({
        where: { id: productId },
        data: {
          internalBarcode,
          barcode: internalBarcode,
          barcodeType,
          barcodeSource: "BillMaster",
          qrCode: qrPayload,
          updatedBy: user.name,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Products",
        action: "Internal Barcode Generated",
        description: `Generated internal BillMaster barcode (${internalBarcode}) for product "${product.name}"`,
        referenceId: product.id,
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Products",
        action: "QR Generated",
        description: `Generated QR code payload for product "${product.name}" (SKU: ${product.sku})`,
        referenceId: product.id,
        tx,
      });

      return prod;
    });

    return NextResponse.json({
      success: true,
      message: `BillMaster internal barcode (${internalBarcode}) generated successfully.`,
      product: {
        id: updatedProduct.id,
        name: updatedProduct.name,
        sku: updatedProduct.sku,
        internalBarcode: updatedProduct.internalBarcode,
        barcodeSource: updatedProduct.barcodeSource,
        barcodeType: updatedProduct.barcodeType,
        qrCode: updatedProduct.qrCode,
      },
    });
  } catch (error: any) {
    console.error("POST /api/barcodes/generate error:", error);
    return NextResponse.json({ error: "Failed to generate barcode" }, { status: 500 });
  }
}
