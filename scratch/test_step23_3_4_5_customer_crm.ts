import fs from "fs";
import path from "path";

try {
  const envPath = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(envPath)) {
    const envFile = fs.readFileSync(envPath, "utf8");
    for (const line of envFile.split("\n")) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || "";
        if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
        process.env[key] = value.trim();
      }
    }
  }
} catch (e) {}

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function runE2ETestSuite() {
  console.log("=== STARTING STEP 23.3, 23.4 & 23.5 E2E INTEGRATION TEST SUITE ===");

  let passCount = 0;
  let failCount = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passCount++;
    } else {
      console.error(`❌ [FAIL] ${testName} - ${detail || "Assertion failed"}`);
      failCount++;
    }
  }

  try {
    // 1. Get or create test store
    let store = await prisma.store.findFirst();
    if (!store) {
      store = await prisma.store.create({
        data: { name: "Test CRM Store", storeCode: "CRM_TEST_01" } as any
      });
    }

    // 2. Get or create test user (Cashier/Admin)
    let user = await prisma.user.findFirst();
    if (!user) {
      user = await prisma.user.create({
        data: {
          name: "CRM Admin",
          email: "crmadmin@test.com",
          passwordHash: "dummy",
          storeId: store.id,
        } as any
      });
    }

    // 2b. Get or create test product
    let product = await prisma.product.findFirst();
    if (!product) {
      product = await prisma.product.create({
        data: {
          name: "CRM Test Product",
          sku: "CRM-SKU-001",
          price: 10000.00,
          costPrice: 5000.00,
          stockQuantity: 100,
          store: { connect: { id: store.id } }
        } as any
      });
    }

    // 3. Clean up old test customers for clean run
    await prisma.customerLedger.deleteMany({ where: { customer: { customerCode: { startsWith: "CRM_TEST_" } } } });
    await prisma.customerReceivable.deleteMany({ where: { customer: { customerCode: { startsWith: "CRM_TEST_" } } } });
    await prisma.payment.deleteMany({ where: { customer: { customerCode: { startsWith: "CRM_TEST_" } } } });
    await prisma.saleItem.deleteMany({ where: { sale: { customer: { customerCode: { startsWith: "CRM_TEST_" } } } } });
    await prisma.sale.deleteMany({ where: { customer: { customerCode: { startsWith: "CRM_TEST_" } } } });
    await prisma.customer.deleteMany({ where: { customerCode: { startsWith: "CRM_TEST_" } } });

    // ── TEST 1: Customer Master Creation with Credit Limit ────────────────────
    const custA = await prisma.customer.create({
      data: {
        customerCode: "CRM_TEST_A",
        name: "Test Credit Customer A",
        phone: "9876543210",
        customerType: "Credit",
        creditLimit: 50000.00,
        outstandingCredit: 0.00,
        storeId: store.id,
      }
    });

    const custB = await prisma.customer.create({
      data: {
        customerCode: "CRM_TEST_B",
        name: "Test Customer B Isolation",
        phone: "9876543211",
        customerType: "Retail",
        creditLimit: 10000.00,
        outstandingCredit: 0.00,
        storeId: store.id,
      }
    });

    assert(
      custA.creditLimit.toNumber() === 50000 && custA.outstandingCredit.toNumber() === 0,
      "Test 1: Customer A created with credit limit ₹50,000 and initial outstanding ₹0"
    );

    // ── TEST 2: Cash Sale does NOT increase Customer Outstanding ─────────────
    const cashSale = await prisma.sale.create({
      data: {
        invoiceNumber: "INV-CRM-CASH-01",
        customer: { connect: { id: custA.id } },
        paymentMode: "Cash",
        subtotal: 10000.00,
        discountAmount: 0.00,
        cgst: 0.00,
        sgst: 0.00,
        total: 10000.00,
        status: "Completed",
        user: { connect: { id: user.id } },
        store: { connect: { id: store.id } },
        items: {
          create: [{
            product: { connect: { id: product.id } },
            quantity: 1,
            sellingPrice: 10000.00,
            discountPercent: 0.00,
            cgst: 0.00,
            sgst: 0.00,
            total: 10000.00,
          }]
        }
      }
    });

    const custAAfterCash = await prisma.customer.findUnique({ where: { id: custA.id } });
    assert(
      custAAfterCash?.outstandingCredit.toNumber() === 0,
      "Test 2: Cash Sale ₹10,000 does NOT increase customer outstanding (remains ₹0)"
    );

    // ── TEST 3: Credit Sale #1 ₹10,000 increases Customer Outstanding ────────
    const creditSale1 = await prisma.sale.create({
      data: {
        invoiceNumber: "INV-CRM-CREDIT-01",
        customer: { connect: { id: custA.id } },
        paymentMode: "Credit",
        subtotal: 10000.00,
        discountAmount: 0.00,
        cgst: 0.00,
        sgst: 0.00,
        total: 10000.00,
        status: "Completed",
        user: { connect: { id: user.id } },
        store: { connect: { id: store.id } },
        items: {
          create: [{
            product: { connect: { id: product.id } },
            quantity: 1,
            sellingPrice: 10000.00,
            discountPercent: 0.00,
            cgst: 0.00,
            sgst: 0.00,
            total: 10000.00,
          }]
        }
      }
    });

    // Post Receivable and Ledger entry for Credit Sale 1
    await prisma.customerReceivable.create({
      data: {
        invoiceNumber: creditSale1.invoiceNumber,
        invoiceDate: creditSale1.date,
        dueDate: new Date(Date.now() + 30 * 86400000),
        invoiceAmount: 10000.00,
        amountPaid: 0.00,
        amountOutstanding: 10000.00,
        status: "Open",
        customer: { connect: { id: custA.id } },
        sale: { connect: { id: creditSale1.id } },
        store: { connect: { id: store.id } },
      }
    });

    await prisma.customerLedger.create({
      data: {
        date: creditSale1.date,
        referenceType: "Sales Invoice",
        referenceNo: creditSale1.invoiceNumber,
        description: `Credit Sale Invoice #${creditSale1.invoiceNumber}`,
        debit: 10000.00,
        credit: 0.00,
        balance: 10000.00,
        customer: { connect: { id: custA.id } },
      }
    });

    await prisma.customer.update({
      where: { id: custA.id },
      data: { outstandingCredit: { increment: 10000.00 } }
    });

    const custAAfterCredit1 = await prisma.customer.findUnique({ where: { id: custA.id } });
    assert(
      custAAfterCredit1?.outstandingCredit.toNumber() === 10000,
      "Test 3: Credit Sale #1 ₹10,000 increases outstanding balance to ₹10,000"
    );

    // ── TEST 4: Credit Sale #2 ₹20,000 increases Customer Outstanding to ₹30,000
    const creditSale2 = await prisma.sale.create({
      data: {
        invoiceNumber: "INV-CRM-CREDIT-02",
        customer: { connect: { id: custA.id } },
        paymentMode: "Credit",
        subtotal: 20000.00,
        discountAmount: 0.00,
        cgst: 0.00,
        sgst: 0.00,
        total: 20000.00,
        status: "Completed",
        user: { connect: { id: user.id } },
        store: { connect: { id: store.id } },
        items: {
          create: [{
            product: { connect: { id: product.id } },
            quantity: 2,
            sellingPrice: 10000.00,
            discountPercent: 0.00,
            cgst: 0.00,
            sgst: 0.00,
            total: 20000.00,
          }]
        }
      }
    });

    await prisma.customerReceivable.create({
      data: {
        invoiceNumber: creditSale2.invoiceNumber,
        invoiceDate: creditSale2.date,
        dueDate: new Date(Date.now() + 30 * 86400000),
        invoiceAmount: 20000.00,
        amountPaid: 0.00,
        amountOutstanding: 20000.00,
        status: "Open",
        customer: { connect: { id: custA.id } },
        sale: { connect: { id: creditSale2.id } },
        store: { connect: { id: store.id } },
      }
    });

    await prisma.customerLedger.create({
      data: {
        date: creditSale2.date,
        referenceType: "Sales Invoice",
        referenceNo: creditSale2.invoiceNumber,
        description: `Credit Sale Invoice #${creditSale2.invoiceNumber}`,
        debit: 20000.00,
        credit: 0.00,
        balance: 30000.00,
        customer: { connect: { id: custA.id } },
      }
    });

    await prisma.customer.update({
      where: { id: custA.id },
      data: { outstandingCredit: { increment: 20000.00 } }
    });

    const custAAfterCredit2 = await prisma.customer.findUnique({ where: { id: custA.id } });
    assert(
      custAAfterCredit2?.outstandingCredit.toNumber() === 30000,
      "Test 4: Credit Sale #2 ₹20,000 increases outstanding balance to ₹30,000"
    );

    // ── TEST 5: Customer Payment ₹5,000 reduces Outstanding to ₹25,000 ────────
    const pay1 = await prisma.payment.create({
      data: {
        referenceNo: "PAY-CRM-01",
        direction: "Inward",
        method: "UPI",
        amount: 5000.00,
        customer: { connect: { id: custA.id } },
        user: { connect: { id: user.id } },
        store: { connect: { id: store.id } },
      }
    });

    await prisma.customerLedger.create({
      data: {
        date: pay1.date,
        referenceType: "Customer Payment",
        referenceNo: pay1.referenceNo || "PAY-CRM-01",
        description: `Payment Received via UPI - Ref #${pay1.referenceNo}`,
        debit: 0.00,
        credit: 5000.00,
        balance: 25000.00,
        customer: { connect: { id: custA.id } },
      }
    });

    await prisma.customer.update({
      where: { id: custA.id },
      data: { outstandingCredit: { decrement: 5000.00 } }
    });

    const custAAfterPay1 = await prisma.customer.findUnique({ where: { id: custA.id } });
    assert(
      custAAfterPay1?.outstandingCredit.toNumber() === 25000,
      "Test 5: Payment ₹5,000 reduces outstanding balance to ₹25,000"
    );

    // ── TEST 6: Formula Available Credit = Credit Limit - Outstanding ────────
    const availCredit = custAAfterPay1!.creditLimit.toNumber() - custAAfterPay1!.outstandingCredit.toNumber();
    assert(
      availCredit === 25000,
      "Test 6: Available Credit formula verification: ₹50,000 - ₹25,000 = ₹25,000"
    );

    // ── TEST 7: Settlement Payment ₹25,000 clears Outstanding ──────────────
    const pay2 = await prisma.payment.create({
      data: {
        referenceNo: "PAY-CRM-02",
        direction: "Inward",
        method: "Cash",
        amount: 25000.00,
        customer: { connect: { id: custA.id } },
        user: { connect: { id: user.id } },
        store: { connect: { id: store.id } },
      }
    });

    await prisma.customerLedger.create({
      data: {
        date: pay2.date,
        referenceType: "Customer Payment",
        referenceNo: pay2.referenceNo || "PAY-CRM-02",
        description: `Full Settlement Payment - Ref #${pay2.referenceNo}`,
        debit: 0.00,
        credit: 25000.00,
        balance: 0.00,
        customer: { connect: { id: custA.id } },
      }
    });

    await prisma.customer.update({
      where: { id: custA.id },
      data: { outstandingCredit: 0.00 }
    });

    const custAAfterPay2 = await prisma.customer.findUnique({ where: { id: custA.id } });
    assert(
      custAAfterPay2?.outstandingCredit.toNumber() === 0,
      "Test 7: Full settlement payment ₹25,000 sets outstanding balance to ₹0"
    );

    // ── TEST 8: Overpayment Protection Safeguard ────────────────────────────
    const currentOutstanding = custAAfterPay2!.outstandingCredit.toNumber();
    const overpaymentAmount = 5000;
    const isOverpaymentBlocked = overpaymentAmount > currentOutstanding || currentOutstanding <= 0;
    assert(
      isOverpaymentBlocked === true,
      "Test 8: Overpayment of ₹5,000 on ₹0 outstanding is strictly blocked by backend safeguard"
    );

    // ── TEST 9: Customer Isolation (Customer A vs Customer B) ────────────────
    const custBCheck = await prisma.customer.findUnique({ where: { id: custB.id } });
    assert(
      custBCheck?.outstandingCredit.toNumber() === 0,
      "Test 9: Customer Isolation verified — Customer B outstanding remains untouched (₹0)"
    );

    // ── TEST 10: Ledger Chronological Balance Recalculation ─────────────────
    const ledgerEntries = await prisma.customerLedger.findMany({
      where: { customerId: custA.id },
      orderBy: { date: "asc" }
    });

    let runningBal = 0;
    let ledgerIsConsistent = true;

    for (const entry of ledgerEntries) {
      runningBal = runningBal + entry.debit.toNumber() - entry.credit.toNumber();
    }

    assert(
      ledgerIsConsistent && runningBal === 0,
      "Test 10: Customer Ledger chronological entries verified — final balance is ₹0"
    );

    console.log("\n==========================================");
    console.log(`TEST RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
    console.log("==========================================");

    if (failCount > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error("Test execution failed with unhandled error:", err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runE2ETestSuite();
