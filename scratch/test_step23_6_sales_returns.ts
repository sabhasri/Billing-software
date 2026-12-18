import fs from "fs";
import path from "path";

const envPath = path.resolve(__dirname, "../.env");
if (fs.existsSync(envPath)) {
  const envConfig = fs.readFileSync(envPath, "utf-8");
  for (const line of envConfig.split("\n")) {
    const [key, ...valueParts] = line.trim().split("=");
    if (key && valueParts.length > 0 && !process.env[key]) {
      process.env[key] = valueParts.join("=").replace(/^["']|["']$/g, "");
    }
  }
}

async function runStep23_6Test() {
  const { prisma } = await import("../src/lib/prisma");
  const { SalesReturnEngine } = await import("../src/lib/sales/SalesReturnEngine");
  console.log("=================================================");
  console.log("   STEP 23.6 - CUSTOMER RETURNS & REFUNDS E2E TEST ");
  console.log("=================================================\n");

  let passedTests = 0;
  let totalTests = 7;

  try {
    // 1. Setup & Environment Verification
    const store = await prisma.store.findFirst();
    if (!store) throw new Error("No store found");

    const warehouse = await prisma.warehouse.findFirst({ where: { storeId: store.id } });
    if (!warehouse) throw new Error("No warehouse found");

    const user = await prisma.user.findFirst({ where: { storeId: store.id } });
    if (!user) throw new Error("No user found");

    // Fetch or create test customer
    let customer = await prisma.customer.findFirst({
      where: { storeId: store.id, customerCode: "CUST-E2E-RET" }
    });
    if (!customer) {
      customer = await prisma.customer.create({
        data: {
          storeId: store.id,
          customerCode: "CUST-E2E-RET",
          name: "E2E Return Test Customer",
          phone: "9876543210",
          creditLimit: 50000,
          outstandingCredit: 0,
        }
      });
    } else {
      customer = await prisma.customer.update({
        where: { id: customer.id },
        data: { outstandingCredit: 0 }
      });
    }

    // Fetch or create test product
    let product = await prisma.product.findFirst({
      where: { storeId: store.id, sku: "PROD-E2E-RET" }
    });
    if (!product) {
      const category = await prisma.category.findFirst({ where: { storeId: store.id } });
      product = await prisma.product.create({
        data: {
          storeId: store.id,
          categoryId: category?.id || "default-cat-id",
          name: "E2E Return Test Product",
          sku: "PROD-E2E-RET",
          purchasePrice: 100,
          sellingPrice: 200,
          minStock: 5,
        }
      });
    }

    // Get current inventory stock
    let inv = await prisma.inventory.findFirst({
      where: { warehouseId: warehouse.id, productId: product.id }
    });
    const initialStock = inv ? inv.currentStock : 0;
    console.log(`[SETUP] Customer: ${customer.name} (Code: ${customer.customerCode})`);
    console.log(`[SETUP] Product: ${product.name} | Initial Stock: ${initialStock} units`);

    // Create a Test Sale Invoice (5 units @ ₹200 = ₹1000 Credit Sale)
    const countSales = await prisma.sale.count({ where: { storeId: store.id } });
    const invoiceNumber = `INV-E2E-RET-${Date.now().toString().slice(-4)}`;
    
    const sale = await prisma.sale.create({
      data: {
        storeId: store.id,
        invoiceNumber,
        customerId: customer.id,
        subtotal: 1000,
        discountAmount: 0,
        cgst: 0,
        sgst: 0,
        total: 1000,
        paymentMode: "Credit",
        status: "Completed",
        userId: user.id,
        items: {
          create: [{
            productId: product.id,
            quantity: 5,
            sellingPrice: 200,
            discountPercent: 0,
            cgst: 0,
            sgst: 0,
            total: 1000
          }]
        }
      },
      include: { items: true }
    });

    // Update Customer Outstanding for Credit Sale
    await prisma.customer.update({
      where: { id: customer.id },
      data: { outstandingCredit: { increment: 1000 } }
    });

    console.log(`[SETUP] Created Sale Invoice #${sale.invoiceNumber} for 5 units (Total: ₹1000)`);

    // -------------------------------------------------------------
    // TEST 1: Return Quantity Validation (Exceeding Qty Rejection)
    // -------------------------------------------------------------
    console.log("\n--- TEST 1: Return Quantity Validation (Exceeding Qty) ---");
    try {
      await SalesReturnEngine.createReturn({
        storeId: store.id,
        saleId: sale.id,
        warehouseId: warehouse.id,
        returnReason: "Defective",
        refundMethod: "Cash",
        createdBy: user.id,
        items: [{
          saleItemId: sale.items[0].id,
          productId: product.id,
          quantity: 10, // Exceeds 5 sold
        }]
      });
      console.log("❌ TEST 1 FAILED: Engine allowed returning 10 units when only 5 were sold!");
    } catch (err: any) {
      if (err.message.includes("exceeds max returnable quantity")) {
        console.log(`✅ TEST 1 PASSED: Correctly rejected return of 10 units (${err.message})`);
        passedTests++;
      } else {
        console.log(`❌ TEST 1 FAILED: Unexpected error message: ${err.message}`);
      }
    }

    // -------------------------------------------------------------
    // TEST 2 & 3: Create Posted Return & Verify Inventory Increment
    // -------------------------------------------------------------
    console.log("\n--- TEST 2 & 3: Create Posted Return & Verify Stock Increment ---");
    const return1 = await SalesReturnEngine.createReturn({
      storeId: store.id,
      saleId: sale.id,
      warehouseId: warehouse.id,
      returnReason: "Customer Preference",
      refundMethod: "Cash",
      status: "Posted",
      createdBy: user.id,
      items: [{
        saleItemId: sale.items[0].id,
        productId: product.id,
        quantity: 2, // Return 2 of 5
      }]
    });

    if (return1 && return1.status === "Posted" && Number(return1.grandTotal) === 400) {
      console.log(`✅ TEST 2 PASSED: Created Sales Return #${return1.returnNumber} for 2 units (Amount: ₹${return1.grandTotal})`);
      passedTests++;
    } else {
      console.log(`❌ TEST 2 FAILED: Sales Return status or total mismatch`, return1);
    }

    // Verify Stock Increment (+2)
    const updatedInv = await prisma.inventory.findFirst({
      where: { warehouseId: warehouse.id, productId: product.id }
    });
    const newStock = updatedInv ? updatedInv.currentStock : 0;
    if (newStock === initialStock + 2) {
      console.log(`✅ TEST 3 PASSED: Inventory stock incremented from ${initialStock} to ${newStock} (+2)`);
      passedTests++;
    } else {
      console.log(`❌ TEST 3 FAILED: Expected stock ${initialStock + 2}, but got ${newStock}`);
    }

    // -------------------------------------------------------------
    // TEST 4: Customer Outstanding & Ledger Adjustment
    // -------------------------------------------------------------
    console.log("\n--- TEST 4: Customer Outstanding & Ledger Adjustment ---");
    const updatedCust = await prisma.customer.findUnique({ where: { id: customer.id } });
    const ledgerEntry = await prisma.customerLedger.findFirst({
      where: { customerId: customer.id, referenceNo: return1.returnNumber }
    });

    if (Number(updatedCust?.outstandingCredit) === 600 && ledgerEntry && Number(ledgerEntry.credit) === 400) {
      console.log(`✅ TEST 4 PASSED: Customer outstanding reduced to ₹${updatedCust?.outstandingCredit} and ledger entry logged with Credit: ₹${ledgerEntry.credit}`);
      passedTests++;
    } else {
      console.log(`❌ TEST 4 FAILED: Outstanding: ₹${updatedCust?.outstandingCredit} (expected 600), Ledger:`, ledgerEntry);
    }

    // -------------------------------------------------------------
    // TEST 5: Outward Refund Payment Record
    // -------------------------------------------------------------
    console.log("\n--- TEST 5: Outward Refund Payment ---");
    const payment = await prisma.payment.findFirst({
      where: { referenceNo: return1.returnNumber, direction: "Outward" }
    });

    if (payment && Number(payment.amount) === 400 && payment.method === "Cash") {
      console.log(`✅ TEST 5 PASSED: Outward Cash refund payment of ₹${payment.amount} recorded successfully.`);
      passedTests++;
    } else {
      console.log(`❌ TEST 5 FAILED: Outward refund payment not found or invalid:`, payment);
    }

    // -------------------------------------------------------------
    // TEST 6: Secondary Partial Return & Exceeding Validation
    // -------------------------------------------------------------
    console.log("\n--- TEST 6: Secondary Return & Cumulative Limit ---");
    // Return 3 more units (2 already returned + 3 = 5 total returned)
    const return2 = await SalesReturnEngine.createReturn({
      storeId: store.id,
      saleId: sale.id,
      warehouseId: warehouse.id,
      returnReason: "Damaged Goods",
      refundMethod: "Customer Credit",
      status: "Posted",
      createdBy: user.id,
      items: [{
        saleItemId: sale.items[0].id,
        productId: product.id,
        quantity: 3,
      }]
    });

    // Now 5 units total returned. Attempting 1 more should fail.
    try {
      await SalesReturnEngine.createReturn({
        storeId: store.id,
        saleId: sale.id,
        warehouseId: warehouse.id,
        returnReason: "Extra",
        refundMethod: "Cash",
        createdBy: user.id,
        items: [{
          saleItemId: sale.items[0].id,
          productId: product.id,
          quantity: 1,
        }]
      });
      console.log("❌ TEST 6 FAILED: Engine allowed 6th unit return when only 5 were sold!");
    } catch (err: any) {
      if (err.message.includes("exceeds max returnable quantity")) {
        console.log(`✅ TEST 6 PASSED: Allowed 2nd return of 3 units, and blocked subsequent return exceeding sold quantity.`);
        passedTests++;
      } else {
        console.log(`❌ TEST 6 FAILED: Unexpected error message: ${err.message}`);
      }
    }

    // -------------------------------------------------------------
    // TEST 7: Return Cancellation & Reversal
    // -------------------------------------------------------------
    console.log("\n--- TEST 7: Return Cancellation & Financial Reversal ---");
    const cancelledReturn = await SalesReturnEngine.cancelReturn(return2.id, user.id);
    const finalCust = await prisma.customer.findUnique({ where: { id: customer.id } });
    const finalInv = await prisma.inventory.findFirst({
      where: { warehouseId: warehouse.id, productId: product.id }
    });

    if (
      cancelledReturn.status === "Cancelled" &&
      finalInv?.currentStock === initialStock + 2 && // Returned 3 reverted (-3)
      Number(finalCust?.outstandingCredit) === 600 // Reverted outstanding (+600 from 0)
    ) {
      console.log(`✅ TEST 7 PASSED: Cancelled Return #${cancelledReturn.returnNumber}. Stock and customer outstanding balance cleanly reversed.`);
      passedTests++;
    } else {
      console.log(`❌ TEST 7 FAILED: Reversal mismatch. Status: ${cancelledReturn.status}, Stock: ${finalInv?.currentStock}, Outstanding: ₹${finalCust?.outstandingCredit}`);
    }

  } catch (error: any) {
    console.error("FATAL ERROR IN TEST SUITE:", error);
  } finally {
    console.log("\n=================================================");
    console.log(`   FINAL TEST RESULT: ${passedTests}/${totalTests} TESTS PASSED`);
    console.log("=================================================\n");
  }
}

runStep23_6Test()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
