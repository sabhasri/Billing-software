// Extra barcodes of one product (the product's own barcode fields stay on the product).
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { addProductBarcode, POS_PRODUCT_INCLUDE, stockByWarehouse, toPosProduct } from "@/lib/barcode/lookup";
import { BARCODE_TYPES, codeVariants, detectType, type BarcodeType } from "@/lib/barcode/normalize";

type Context = { params: Promise<{ id: string }> };

const schema = z.object({
  code: z.string().trim().min(1, "Barcode number is required").max(200),
  barcodeType: z.enum(BARCODE_TYPES as [BarcodeType, ...BarcodeType[]]).optional(),
  packSize: z.number().int().min(1, "Pack size must be 1 or more").max(10000).default(1),
});

async function findProduct(context: Context) {
  const user = await getCurrentUser();
  const store = user?.store || (await prisma.store.findFirst());
  const { id } = await context.params;
  const product = store
    ? await prisma.product.findFirst({
        where: { id, storeId: store.id, status: { not: "Deleted" } },
        include: { ...POS_PRODUCT_INCLUDE, barcodes: { orderBy: { createdAt: "asc" as const } } },
      })
    : null;
  return { user, store, product };
}

const notFound = () => NextResponse.json({ error: "Product not found" }, { status: 404 });

export async function GET(_req: NextRequest, context: Context) {
  try {
    const denied = await requirePermission("products.view");
    if (denied) return denied;
    const { product } = await findProduct(context);
    if (!product) return notFound();
    return NextResponse.json({ mainBarcode: product.barcode || "", barcodes: product.barcodes });
  } catch (error) {
    console.error("GET product barcodes error:", error);
    return NextResponse.json({ error: "Could not load barcodes." }, { status: 500 });
  }
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const denied = await requirePermission("products.edit");
    if (denied) return denied;
    const { user, store, product } = await findProduct(context);
    if (!user || !store || !product) return notFound();

    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const { code, packSize } = parsed.data;
    // The main barcode is already known. It is only worth adding again to change the pack size.
    const own = new Set(
      [product.barcode, product.manufacturerBarcode, product.internalBarcode].flatMap(c => codeVariants(c || "").map(v => v.toUpperCase()))
    );
    if (packSize === 1 && codeVariants(code).some(v => own.has(v.toUpperCase()))) {
      return NextResponse.json({ error: "That is already the main barcode of this product." }, { status: 400 });
    }
    const barcode = await prisma.$transaction(tx =>
      addProductBarcode(tx, {
        storeId: store.id,
        productId: product.id,
        code,
        barcodeType: parsed.data.barcodeType || detectType(code),
        packSize,
      })
    );
    await createAuditLog({
      userId: user.id,
      module: "Product Management",
      action: "Barcode Added",
      description: `Added barcode "${barcode.code}" (pack of ${barcode.packSize}) to "${product.name}"`,
      referenceId: product.id,
    });

    const view = toPosProduct({ ...product, barcodes: [...product.barcodes, barcode] });
    return NextResponse.json({ barcode, product: view, stock: stockByWarehouse(product) }, { status: 201 });
  } catch (error: any) {
    console.error("POST product barcode error:", error);
    return NextResponse.json({ error: error.message || "Barcode was not saved." }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest, context: Context) {
  try {
    const denied = await requirePermission("products.edit");
    if (denied) return denied;
    const { user, product } = await findProduct(context);
    if (!user || !product) return notFound();

    const barcode = product.barcodes.find((b: any) => b.id === req.nextUrl.searchParams.get("barcodeId"));
    if (!barcode) return NextResponse.json({ error: "Barcode not found" }, { status: 404 });
    await prisma.productBarcode.delete({ where: { id: (barcode as any).id } });
    await createAuditLog({
      userId: user.id,
      module: "Product Management",
      action: "Barcode Removed",
      description: `Removed barcode "${barcode.code}" from "${product.name}"`,
      referenceId: product.id,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE product barcode error:", error);
    return NextResponse.json({ error: "Barcode was not removed." }, { status: 500 });
  }
}
