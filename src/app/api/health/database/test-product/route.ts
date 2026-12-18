import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("settings.manage");
    if (denied) return denied;

    // 1. Validate Store exists or initialize default
    let store = await prisma.store.findFirst();
    if (!store) {
      store = await prisma.store.create({
        data: {
          name: "BillMaster Enterprise POS Diagnostic",
          address: "Sector 5, Rohini, Delhi",
          phone: "+91 98765 43210",
          email: "billing@billmaster.com"
        }
      });
    }

    // 2. Find or create Category Hardware
    let category = await prisma.category.findFirst({
      where: { storeId: store.id, name: { equals: "Hardware", mode: "insensitive" } }
    });
    if (!category) {
      category = await prisma.category.create({
        data: {
          storeId: store.id,
          name: "Hardware",
          description: "Hardware items diagnostic category"
        }
      });
    }

    const testSku = `DIAG-BOLT-${Date.now().toString().slice(-4)}`;
    
    // 3. Insert Product (Create)
    const product = await prisma.product.create({
      data: {
        storeId: store.id,
        categoryId: category.id,
        name: "Diagnostic Bolt",
        sku: testSku,
        purchasePrice: 5.00,
        sellingPrice: 8.00,
        gstRate: 18.00,
        minStock: 10,
        status: "Active"
      }
    });

    // 4. Query Product (Read)
    const readProduct = await prisma.product.findUnique({
      where: { id: product.id },
      include: { category: true }
    });

    if (!readProduct || readProduct.sku !== testSku) {
      throw new Error(`Read verification failed. Expected SKU: ${testSku}, Got: ${readProduct?.sku}`);
    }

    // 5. Modify Product (Update)
    const updatedProduct = await prisma.product.update({
      where: { id: product.id },
      data: {
        name: "Diagnostic Bolt - Updated"
      }
    });

    if (updatedProduct.name !== "Diagnostic Bolt - Updated") {
      throw new Error(`Update verification failed. Expected name: 'Diagnostic Bolt - Updated', Got: '${updatedProduct.name}'`);
    }

    // 6. Delete Product (Delete)
    await prisma.product.delete({
      where: { id: product.id }
    });

    // Confirm deletion
    const deletedCheck = await prisma.product.findUnique({
      where: { id: product.id }
    });

    if (deletedCheck) {
      throw new Error("Delete verification failed. Record still exists in the database.");
    }

    return NextResponse.json({
      success: true,
      steps: {
        findCategory: "Passed",
        insertProduct: `Passed (ID: ${product.id})`,
        readProduct: "Passed",
        updateProduct: "Passed",
        deleteProduct: "Passed"
      }
    });
  } catch (error: any) {
    console.error("Database CRUD test failed:", error);
    return NextResponse.json(
      {
        success: false,
        error: error.message || "Database operation check failed",
        code: error.code || "CRUD_TEST_ERROR",
        details: error.stack || String(error)
      },
      { status: 500 }
    );
  }
}
