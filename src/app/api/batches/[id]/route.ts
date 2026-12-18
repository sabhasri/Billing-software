import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const updateBatchSchema = z.object({
  batchNumber: z.string().optional(),
  lotNumber: z.string().optional().nullable(),
  manufacturingDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  unitCost: z.number().min(0).optional(),
  sellingPrice: z.number().min(0).optional(),
  status: z.enum(["Active", "Reserved", "Expired", "Near Expiry", "Sold Out", "Damaged", "Returned", "Disposed", "Recalled"]).optional(),
  notes: z.string().optional().nullable(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const { id } = await params;
    const batch = await prisma.inventoryBatch.findUnique({
      where: { id },
      include: {
        product: { select: { id: true, name: true, sku: true, unit: true, trackBatch: true, trackSerial: true, trackExpiry: true } },
        warehouse: { select: { id: true, name: true, code: true } },
        supplier: { select: { id: true, name: true, phone: true } },
      },
    });

    if (!batch) {
      return NextResponse.json({ error: "Inventory batch not found" }, { status: 404 });
    }

    return NextResponse.json(batch);
  } catch (error: any) {
    console.error("GET /api/batches/:id error:", error);
    return NextResponse.json({ error: "Failed to fetch batch details" }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const { id } = await params;
    const existing = await prisma.inventoryBatch.findUnique({
      where: { id },
      include: { product: true },
    });

    if (!existing) {
      return NextResponse.json({ error: "Inventory batch not found" }, { status: 404 });
    }

    const body = await req.json();
    const validation = updateBatchSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const data = validation.data;

    const updatedBatch = await prisma.$transaction(async (tx) => {
      const b = await tx.inventoryBatch.update({
        where: { id },
        data: {
          batchNumber: data.batchNumber ? data.batchNumber.trim() : existing.batchNumber,
          lotNumber: data.lotNumber !== undefined ? data.lotNumber : existing.lotNumber,
          manufacturingDate: data.manufacturingDate ? new Date(data.manufacturingDate) : existing.manufacturingDate,
          expiryDate: data.expiryDate ? new Date(data.expiryDate) : existing.expiryDate,
          unitCost: data.unitCost !== undefined ? data.unitCost : existing.unitCost,
          sellingPrice: data.sellingPrice !== undefined ? data.sellingPrice : existing.sellingPrice,
          status: data.status || existing.status,
          notes: data.notes !== undefined ? data.notes : existing.notes,
        },
      });

      await createAuditLog({
        userId: user.id,
        module: "Inventory",
        action: "Batch Updated",
        description: `Updated details for batch #${b.batchNumber} (Product: ${existing.product.name})`,
        referenceId: b.id,
        tx,
      });

      return b;
    });

    return NextResponse.json(updatedBatch);
  } catch (error: any) {
    console.error("PUT /api/batches/:id error:", error);
    return NextResponse.json({ error: "Failed to update batch" }, { status: 500 });
  }
}
