import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { EXCEPT_UNSAVED } from "@/lib/products/unsaved";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

const categoryUpdateSchema = z.object({
  name: z.string().min(1, "Category name is required").max(100, "Category name cannot exceed 100 characters"),
  description: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).default("Active")
});

// UUID verification regex
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    const { id } = await params;

    // 1. Validate ID format
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Invalid Category ID format. Must be a UUID." }, { status: 400 });
    }

    const body = await req.json();

    // 2. Validate request body
    const validation = categoryUpdateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, description, status } = validation.data;

    // 3. Find the target category
    const category = await prisma.category.findUnique({
      where: { id }
    });

    if (!category) {
      return NextResponse.json({ error: "Category not found." }, { status: 404 });
    }

    // 4. Check if the updated name duplicates another category in the same store
    if (name.toLowerCase() !== category.name.toLowerCase()) {
      const duplicate = await prisma.category.findFirst({
        where: {
          storeId: category.storeId,
          name: { equals: name, mode: "insensitive" },
          NOT: { id }
        }
      });

      if (duplicate) {
        return NextResponse.json(
          { error: `Category with name '${name}' already exists.` },
          { status: 400 }
        );
      }
    }

    // 5. Update category
    const updated = await prisma.category.update({
      where: { id },
      data: {
        name,
        description: description || "",
        status
      },
      include: {
        _count: {
          select: { products: { where: EXCEPT_UNSAVED } }
        }
      }
    });

    await createAuditLog({
      userId: user.id,
      module: "Categories",
      action: "Category Update",
      description: `Updated category ${updated.name}`,
      referenceId: updated.id,
    });

    return NextResponse.json({
      message: "Category updated successfully.",
      category: {
        id: updated.id,
        storeId: updated.storeId,
        name: updated.name,
        description: updated.description || "",
        status: updated.status,
        productCount: updated._count.products,
        createdAt: updated.createdAt,
        updatedAt: updated.updatedAt
      }
    }, { status: 200 });

  } catch (error: any) {
    console.error("PUT Category API error:", error);
    return NextResponse.json({ error: "Database error or internal server failure" }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    const { id } = await params;

    // 1. Validate ID format
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Invalid Category ID format. Must be a UUID." }, { status: 400 });
    }

    // 2. Find target category
    const category = await prisma.category.findUnique({
      where: { id }
    });

    if (!category) {
      return NextResponse.json({ error: "Category not found." }, { status: 404 });
    }

    // 3. Prevent deletion if referenced by existing products
    const productCount = await prisma.product.count({
      where: { categoryId: id }
    });

    if (productCount > 0) {
      return NextResponse.json(
        { error: "Cannot delete category because it is referenced by existing products." },
        { status: 400 }
      );
    }

    // 4. Safely delete the category
    await prisma.category.delete({
      where: { id }
    });

    await createAuditLog({
      userId: user.id,
      module: "Categories",
      action: "Category Delete",
      description: `Deleted category "${category.name}"`,
      referenceId: category.id,
    });

    return NextResponse.json({
      message: "Category deleted successfully."
    }, { status: 200 });

  } catch (error: any) {
    console.error("DELETE Category API error:", error);
    return NextResponse.json({ error: "Database error or internal server failure" }, { status: 500 });
  }
}
