import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";
import { requirePermission } from "@/lib/permissions";
import { z } from "zod";

const recallSchema = z.object({
  batchNumber: z.string().optional(),
  lotNumber: z.string().optional(),
  serialNumber: z.string().optional(),
  reason: z.string().min(1, "Recall reason is required"),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("inventory.view");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const body = await req.json();
    const validation = recallSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { batchNumber, lotNumber, serialNumber, reason } = validation.data;

    if (!batchNumber && !lotNumber && !serialNumber) {
      return NextResponse.json(
        { error: "At least one of batchNumber, lotNumber, or serialNumber is required to execute a product recall." },
        { status: 400 }
      );
    }

    const where: any = {};
    if (batchNumber) where.batchNumber = batchNumber.trim();
    if (lotNumber) where.lotNumber = lotNumber.trim();
    if (serialNumber) where.serialNumber = serialNumber.trim();

    const matchingBatches = await prisma.inventoryBatch.findMany({
      where,
      include: { product: true },
    });

    if (matchingBatches.length === 0) {
      return NextResponse.json({ error: "No matching inventory batches found for recall criteria." }, { status: 404 });
    }

    const batchIds = matchingBatches.map((b) => b.id);

    await prisma.$transaction(async (tx) => {
      await tx.inventoryBatch.updateMany({
        where: { id: { in: batchIds } },
        data: {
          isRecalled: true,
          status: "Recalled",
          recallReason: reason,
        },
      });

      for (const b of matchingBatches) {
        await createAuditLog({
          userId: user.id,
          module: "Inventory",
          action: "Batch Recalled",
          description: `Executed product recall on batch #${b.batchNumber} (Reason: ${reason})`,
          referenceId: b.id,
          tx,
        });
      }
    });

    return NextResponse.json({
      success: true,
      message: `Product recall executed successfully. ${matchingBatches.length} batch records marked as RECALLED. Sales suspended.`,
      recalledCount: matchingBatches.length,
    });
  } catch (error: any) {
    console.error("POST /api/batches/recall error:", error);
    return NextResponse.json({ error: "Failed to execute product recall" }, { status: 500 });
  }
}
