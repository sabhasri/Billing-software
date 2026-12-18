import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(req: NextRequest) {
  const startTime = Date.now();
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const code = (searchParams.get("code") || searchParams.get("q") || "").trim();

    if (!code) {
      return NextResponse.json({ error: "Barcode query string required" }, { status: 400 });
    }

    const user = await getCurrentUser();
    const store = user?.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    // 1. Manufacturer Barcode Lookup (Priority 1)
    let product = await prisma.product.findFirst({
      where: {
        storeId: store.id,
        status: { not: "Deleted" },
        manufacturerBarcode: { equals: code, mode: "insensitive" },
      },
      include: { category: true, warehouse: true },
    });

    let matchedBy = "Manufacturer Barcode";

    // 2. BillMaster Internal Barcode Lookup (Priority 2)
    if (!product) {
      product = await prisma.product.findFirst({
        where: {
          storeId: store.id,
          status: { not: "Deleted" },
          OR: [
            { internalBarcode: { equals: code, mode: "insensitive" } },
            { barcode: { equals: code, mode: "insensitive" } },
          ],
        },
        include: { category: true, warehouse: true },
      });
      matchedBy = "BillMaster Barcode";
    }

    // 3. SKU Lookup (Priority 3)
    if (!product) {
      product = await prisma.product.findFirst({
        where: {
          storeId: store.id,
          status: { not: "Deleted" },
          sku: { equals: code, mode: "insensitive" },
        },
        include: { category: true, warehouse: true },
      });
      matchedBy = "SKU";
    }

    // 4. QR Code Lookup (Priority 4)
    if (!product) {
      product = await prisma.product.findFirst({
        where: {
          storeId: store.id,
          status: { not: "Deleted" },
          qrCode: { contains: code, mode: "insensitive" },
        },
        include: { category: true, warehouse: true },
      });
      matchedBy = "QR Code";
    }

    // 5. Product Name Exact/Partial Match (Priority 5)
    if (!product) {
      product = await prisma.product.findFirst({
        where: {
          storeId: store.id,
          status: { not: "Deleted" },
          name: { contains: code, mode: "insensitive" },
        },
        include: { category: true, warehouse: true },
      });
      matchedBy = "Product Name";
    }

    // If Product Not Found
    if (!product) {
      return NextResponse.json(
        {
          found: false,
          searchCode: code,
          message: `Product with barcode/SKU '${code}' was not found in database.`,
          options: ["Create Product", "Try Again", "Cancel"],
          latencyMs: Date.now() - startTime,
        },
        { status: 404 }
      );
    }

    // Update lastScannedAt timestamp silently
    prisma.product
      .update({
        where: { id: product.id },
        data: { lastScannedAt: new Date() },
      })
      .catch((e) => console.error("Error updating lastScannedAt:", e));

    // Audit Log
    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Products",
        action: "Barcode Scanned",
        description: `Scanned ${matchedBy} "${code}" for product "${product.name}"`,
        referenceId: product.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    const activeBarcode = product.manufacturerBarcode || product.internalBarcode || product.barcode || product.sku;
    const activeBarcodeSource = product.manufacturerBarcode ? "Manufacturer" : "BillMaster";

    return NextResponse.json({
      found: true,
      matchedBy,
      latencyMs: Date.now() - startTime,
      product: {
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: activeBarcode,
        manufacturerBarcode: product.manufacturerBarcode,
        internalBarcode: product.internalBarcode || product.barcode,
        barcodeType: product.barcodeType || "Code128",
        barcodeSource: activeBarcodeSource,
        qrCode: product.qrCode || `BM-QR-${product.sku}`,
        category: product.category.name,
        unit: product.unit,
        purchasePrice: Number(product.purchasePrice),
        sellingPrice: Number(product.sellingPrice),
        mrp: Number(product.mrp || product.sellingPrice),
        taxPercentage: Number(product.taxPercentage || product.gstRate || 0),
        discountPercentage: Number(product.discountPercentage || 0),
        currentStock: product.openingStock,
        imageUrl: product.imageUrl || "",
      },
    });
  } catch (error: any) {
    console.error("GET /api/barcodes/search error:", error);
    return NextResponse.json({ error: "Failed to search barcode" }, { status: 500 });
  }
}
