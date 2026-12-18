import { NextRequest, NextResponse } from "next/server";
import { requireSignIn } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { EXCEPT_UNSAVED } from "@/lib/products/unsaved";
import { z } from "zod";
import { getCurrentUser } from "@/lib/currentUser";
import { createAuditLog } from "@/lib/auditLogger";

const categoryCreateSchema = z.object({
  name: z.string().min(1, "Category name is required").max(100, "Category name cannot exceed 100 characters"),
  description: z.string().optional().nullable(),
  status: z.enum(["Active", "Inactive"]).default("Active")
});

export async function GET(req: NextRequest) {
  try {
    const denied = await requireSignIn();
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "All";

    // 1. Retrieve the default store
    let store = await prisma.store.findFirst();
    if (!store) {
      // Create a default store if one doesn't exist yet
      store = await prisma.store.create({
        data: {
          name: "BillMaster Enterprise POS",
          address: "Sector 5, Rohini, Delhi",
          phone: "+91 98765 43210",
          email: "billing@billmaster.com"
        }
      });
    }

    // 2. Build where conditions
    const where: any = {
      storeId: store.id
    };

    if (search) {
      where.name = {
        contains: search,
        mode: "insensitive"
      };
    }

    if (status !== "All") {
      where.status = status;
    }

    // 3. Fetch categories from PostgreSQL
    const dbCategories = await prisma.category.findMany({
      where,
      include: {
        _count: {
          select: { products: { where: EXCEPT_UNSAVED } }
        }
      },
      orderBy: {
        createdAt: "desc"
      }
    });

    // 4. Map to target response format
    const mapped = dbCategories.map((c) => ({
      id: c.id,
      storeId: c.storeId,
      name: c.name,
      description: c.description || "",
      status: c.status,
      productCount: c._count.products,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt
    }));

    return NextResponse.json(mapped);
  } catch (error: any) {
    console.error("GET Categories API error:", error);
    return NextResponse.json({ error: "Failed to fetch categories" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }
    const body = await req.json();

    // 1. Zod validation
    const validation = categoryCreateSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json(
        { error: "Validation failed", details: validation.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { name, description, status } = validation.data;

    // 2. Retrieve default Store
    let store = await prisma.store.findFirst();
    if (!store) {
      store = await prisma.store.create({
        data: {
          name: "BillMaster Enterprise POS",
          address: "Sector 5, Rohini, Delhi",
          phone: "+91 98765 43210",
          email: "billing@billmaster.com"
        }
      });
    }

    // 3. Check duplicate category name within the same store
    const existing = await prisma.category.findFirst({
      where: {
        storeId: store.id,
        name: { equals: name, mode: "insensitive" }
      }
    });

    if (existing) {
      return NextResponse.json(
        { error: `Category with name '${name}' already exists.` },
        { status: 400 }
      );
    }

    // 4. Insert category in database
    const newCategory = await prisma.category.create({
      data: {
        storeId: store.id,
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
      action: "Category Create",
      description: `Created category ${newCategory.name}`,
      referenceId: newCategory.id,
    });

    return NextResponse.json({
      message: "Category created successfully.",
      category: {
        id: newCategory.id,
        storeId: newCategory.storeId,
        name: newCategory.name,
        description: newCategory.description || "",
        status: newCategory.status,
        productCount: newCategory._count.products,
        createdAt: newCategory.createdAt,
        updatedAt: newCategory.updatedAt
      }
    }, { status: 201 });

  } catch (error: any) {
    console.error("POST Category API error:", error);
    return NextResponse.json({ error: "Database unavailable or internal server error" }, { status: 500 });
  }
}
