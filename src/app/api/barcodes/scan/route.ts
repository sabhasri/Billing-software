import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const body = await req.json();
    const barcode = (body.barcode || body.code || "").trim();

    if (!barcode) {
      return NextResponse.json({ error: "Barcode query string required" }, { status: 400 });
    }

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    // Lookup across Manufacturer Barcode ➔ Internal Barcode ➔ SKU ➔ QR Code
    let product = await prisma.product.findFirst({
      where: {
        storeId: store.id,
        status: { not: "Deleted" },
        OR: [
          { manufacturerBarcode: { equals: barcode, mode: "insensitive" } },
          { internalBarcode: { equals: barcode, mode: "insensitive" } },
          { barcode: { equals: barcode, mode: "insensitive" } },
          { sku: { equals: barcode, mode: "insensitive" } },
          { qrCode: { contains: barcode, mode: "insensitive" } },
        ],
      },
      include: { category: true, warehouse: true },
    });

    if (!product) {
      return NextResponse.json(
        {
          found: false,
          scannedCode: barcode,
          message: `Product with barcode '${barcode}' not found.`,
          options: ["Create Product", "Try Again", "Cancel"],
          latencyMs: Date.now() - startTime,
        },
        { status: 404 }
      );
    }

    prisma.product
      .update({
        where: { id: product.id },
        data: { lastScannedAt: new Date() },
      })
      .catch((e) => console.error("Error updating lastScannedAt:", e));

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "POS",
        action: "Barcode Scanned",
        description: `POS scanned barcode "${barcode}" for product "${product.name}"`,
        referenceId: product.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      found: true,
      latencyMs: Date.now() - startTime,
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.manufacturerBarcode || product.internalBarcode || product.barcode || product.sku,
        manufacturerBarcode: product.manufacturerBarcode,
        internalBarcode: product.internalBarcode || product.barcode,
        barcodeSource: product.manufacturerBarcode ? "Manufacturer" : "BillMaster",
        category: product.category.name,
        unit: product.unit,
        sellingPrice: Number(product.sellingPrice),
        mrp: Number(product.mrp || product.sellingPrice),
        taxPercentage: Number(product.taxPercentage || product.gstRate || 0),
        discountPercentage: Number(product.discountPercentage || 0),
        stock: product.openingStock,
      },
    });
  } catch (error: any) {
    console.error("POST /api/barcodes/scan error:", error);
    return NextResponse.json({ error: "Failed to process scan" }, { status: 500 });
  }
}
