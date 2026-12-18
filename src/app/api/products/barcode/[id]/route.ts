import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("products.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    const { id } = await params;

    const product = await prisma.product.findUnique({
      where: { id },
      include: { store: true, category: true },
    });

    if (!product || product.status === "Deleted") {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    if (user) {
      createAuditLog({
        userId: user.id,
        module: "Products",
        action: "Print Barcode",
        description: `Generated barcode label print data for product "${product.name}" (Barcode: ${product.barcode || product.sku})`,
        referenceId: product.id,
      }).catch((e) => console.error("Audit log error:", e));
    }

    return NextResponse.json({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      barcode: product.barcode || product.sku,
      sellingPrice: Number(product.sellingPrice),
      mrp: product.mrp ? Number(product.mrp) : 0,
      unit: product.unit,
      category: product.category.name,
      storeName: product.store?.name || "BillMaster POS",
    });
  } catch (error: any) {
    console.error("GET /api/products/barcode/:id error:", error);
    return NextResponse.json({ error: "Failed to generate barcode data" }, { status: 500 });
  }
}
