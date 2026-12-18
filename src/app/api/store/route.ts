import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getStore, updateStore } from "@/lib/storeConfig";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

const storeUpdateSchema = z.object({
  name: z.string().min(1, "Store name is required").optional(),
  logo: z.string().nullable().optional(),
  businessType: z.string().optional(),
  address: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("Invalid email format").or(z.string().length(0)).optional(),
  gstNumber: z.string().nullable().optional(),
  panNumber: z.string().nullable().optional(),
  currency: z.string().optional(),
  timezone: z.string().optional(),
  financialYear: z.string().optional(),
  website: z.string().nullable().optional(),
});

export async function GET() {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    console.log("Authenticated user:", currentUser?.email);

    const store = await getStore();
    return NextResponse.json(store);
  } catch (error: any) {
    console.error("GET /api/store error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to retrieve store configuration" },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const validation = storeUpdateSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: validation.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    // Fetch existing store state before applying changes
    const previousStore = await getStore();
    const updateData = validation.data;

    // Apply updates via Prisma through storeConfig helper
    const updatedStore = await updateStore(updateData);

    // Create Audit Logs for modified fields
    try {
      const currentUser = await getCurrentUser();
      const userId = currentUser?.id || "system";

      if (updateData.name !== undefined && updateData.name !== previousStore.name) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Store Name Changed",
          description: `Store name changed from '${previousStore.name}' to '${updatedStore.name}'`,
        });
      }

      if (updateData.logo !== undefined && updateData.logo !== previousStore.logo) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Logo Updated",
          description: "Store logo updated",
        });
      }

      if (updateData.gstNumber !== undefined && updateData.gstNumber !== previousStore.gstNumber) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "GST Updated",
          description: `GSTIN updated from '${previousStore.gstNumber || "N/A"}' to '${updatedStore.gstNumber || "N/A"}'`,
        });
      }

      if (updateData.phone !== undefined && updateData.phone !== previousStore.phone) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Phone Updated",
          description: `Phone updated from '${previousStore.phone || "N/A"}' to '${updatedStore.phone || "N/A"}'`,
        });
      }

      if (updateData.email !== undefined && updateData.email !== previousStore.email) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Email Updated",
          description: `Email updated from '${previousStore.email || "N/A"}' to '${updatedStore.email || "N/A"}'`,
        });
      }

      if (updateData.currency !== undefined && updateData.currency !== previousStore.currency) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Currency Updated",
          description: `Base currency updated from '${previousStore.currency}' to '${updatedStore.currency}'`,
        });
      }

      if (updateData.timezone !== undefined && updateData.timezone !== previousStore.timezone) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Timezone Updated",
          description: `Timezone updated from '${previousStore.timezone}' to '${updatedStore.timezone}'`,
        });
      }

      if (updateData.financialYear !== undefined && updateData.financialYear !== previousStore.financialYear) {
        await createAuditLog({
          userId,
          module: "Settings",
          action: "Financial Year Updated",
          description: `Financial year updated from '${previousStore.financialYear}' to '${updatedStore.financialYear}'`,
        });
      }
    } catch (auditError) {
      console.warn("Audit logging failed during store update:", auditError);
    }

    return NextResponse.json(updatedStore);
  } catch (error: any) {
    console.error("PUT /api/store error:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update store configuration" },
      { status: 500 }
    );
  }
}
