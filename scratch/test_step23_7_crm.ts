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

async function testCRMStep23_7() {
  const { GET: getCustomers, POST: createCustomer } = await import("../src/app/api/customers/route");
  const { GET: getCustomerById, PUT: updateCustomer, DELETE: deleteCustomer } = await import("../src/app/api/customers/[id]/route");
  const { POST: recordPayment } = await import("../src/app/api/customers/[id]/payments/route");
  const { SalesTransactionEngine } = await import("../src/lib/sales/SalesTransactionEngine");
  const { prisma } = await import("../src/lib/prisma");

  console.log("=================================================");
  console.log("  BILLMASTER STEP 23.7 – CRM WORKFLOW STABILITY  ");
  console.log("=================================================\n");

  let passed = 0;
  let total = 9;

  const store = await prisma.store.findFirst();
  if (!store) throw new Error("No store found");

  const user = await prisma.user.findFirst({ where: { storeId: store.id } });
  if (!user) throw new Error("No user found");

  const product = await prisma.product.findFirst({ where: { storeId: store.id } });
  if (!product) throw new Error("No product found for sale test");

  const uniqueCode = `CUST-TEST-${Date.now().toString().slice(-4)}`;
  const uniquePhone = `99${Date.now().toString().slice(-8)}`;
  const uniqueEmail = `crm_test_${Date.now()}@billmaster.com`;

  let createdCustId = "";

  try {
    // -------------------------------------------------------------
    // TEST 1: Create a new customer
    // -------------------------------------------------------------
    console.log("--- TEST 1: Create New Customer Master ---");
    const req1 = new Request("http://localhost:3000/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerCode: uniqueCode,
        name: "Test Customer 23.7",
        phone: uniquePhone,
        email: uniqueEmail,
        address: "123 Commercial Hub",
        city: "Delhi",
        state: "Delhi",
        pincode: "110085",
        gstNumber: "07AAAAA0000A1Z5",
        customerType: "Credit",
        creditLimit: 50000,
        openingBalance: 0,
        status: "Active",
      }),
    });

    const res1 = await createCustomer(req1 as any);
    const data1 = await res1.json();

    if (res1.status === 201 && data1.id && data1.customerCode === uniqueCode) {
      createdCustId = data1.id;
      console.log(`✅ TEST 1 PASSED: Created customer '${data1.name}' (Code: ${data1.customerCode}, Limit: ₹${data1.creditLimit})`);
      passed++;
    } else {
      console.log(`❌ TEST 1 FAILED: Status ${res1.status}, data:`, data1);
    }

    // -------------------------------------------------------------
    // TEST 2: Edit customer
    // -------------------------------------------------------------
    console.log("\n--- TEST 2: Edit Customer Information ---");
    const updatedName = "Test Customer 23.7 (Updated)";
    const req2 = new Request(`http://localhost:3000/api/customers/${createdCustId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: updatedName,
        creditLimit: 60000,
        city: "New Delhi",
      }),
    });

    const res2 = await updateCustomer(req2 as any, { params: Promise.resolve({ id: createdCustId }) });
    const data2 = await res2.json();

    if (res2.status === 200 && data2.name === updatedName && Number(data2.creditLimit) === 60000) {
      console.log(`✅ TEST 2 PASSED: Updated customer name to '${data2.name}' & credit limit to ₹${data2.creditLimit}`);
      passed++;
    } else {
      console.log(`❌ TEST 2 FAILED: Status ${res2.status}, data:`, data2);
    }

    // -------------------------------------------------------------
    // TEST 3: Search customer
    // -------------------------------------------------------------
    console.log("\n--- TEST 3: Search Customer ---");
    const req3 = new Request(`http://localhost:3000/api/customers?search=${uniquePhone}`, { method: "GET" });
    const res3 = await getCustomers(req3 as any);
    const data3 = await res3.json();

    if (res3.status === 200 && Array.isArray(data3) && data3.length > 0 && data3[0].id === createdCustId) {
      console.log(`✅ TEST 3 PASSED: Found customer '${data3[0].name}' by phone search (${uniquePhone})`);
      passed++;
    } else {
      console.log(`❌ TEST 3 FAILED: Status ${res3.status}, data:`, data3);
    }

    // -------------------------------------------------------------
    // TEST 4: Open customer profile & metrics
    // -------------------------------------------------------------
    console.log("\n--- TEST 4: Open Customer Profile & Financial Summary ---");
    const req4 = new Request(`http://localhost:3000/api/customers/${createdCustId}`, { method: "GET" });
    const res4 = await getCustomerById(req4 as any, { params: Promise.resolve({ id: createdCustId }) });
    const data4 = await res4.json();

    const availableCredit4 = Number(data4.creditLimit) - Number(data4.outstandingCredit);
    if (res4.status === 200 && data4.metrics && availableCredit4 === 60000) {
      console.log(`✅ TEST 4 PASSED: Profile loaded. Limit: ₹${data4.creditLimit}, Outstanding: ₹${data4.outstandingCredit}, Available: ₹${availableCredit4}`);
      passed++;
    } else {
      console.log(`❌ TEST 4 FAILED: Status ${res4.status}, data:`, data4);
    }

    // -------------------------------------------------------------
    // TEST 5: Create a credit sale for customer
    // -------------------------------------------------------------
    console.log("\n--- TEST 5: Create Credit POS Sale ---");
    const saleResult = await SalesTransactionEngine.createSale({
      storeId: store.id,
      userId: user.id,
      customerId: createdCustId,
      items: [
        {
          productId: product.id,
          quantity: 2,
          sellingPrice: 5000,
          discountPercent: 0,
          cgst: 450,
          sgst: 450,
          total: 10900,
        },
      ],
      subtotal: 10000,
      discountTotal: 0,
      cgstTotal: 450,
      sgstTotal: 450,
      total: 10900,
      paymentMode: "Credit",
      notes: "CRM Step 23.7 E2E Credit Sale Test",
    });

    // Check customer outstanding after credit sale
    const custAfterSale = await prisma.customer.findUnique({ where: { id: createdCustId } });
    const outstandingAfterSale = Number(custAfterSale?.outstandingCredit || 0);

    if (saleResult && saleResult.success && outstandingAfterSale === 10900) {
      console.log(`✅ TEST 5 PASSED: Credit sale ${saleResult.sale.invoiceNumber} recorded for ₹10,900. Outstanding increased to ₹${outstandingAfterSale}`);
      passed++;
    } else {
      console.log(`❌ TEST 5 FAILED: Expected outstanding ₹10900, got ₹${outstandingAfterSale}`);
    }

    // -------------------------------------------------------------
    // TEST 6: Record customer payment
    // -------------------------------------------------------------
    console.log("\n--- TEST 6: Record Customer Payment ---");
    const req6 = new Request(`http://localhost:3000/api/customers/${createdCustId}/payments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        method: "UPI",
        amount: 4900,
        referenceNo: `UPI-${Date.now().toString().slice(-6)}`,
        note: "Partial payment of invoice",
      }),
    });

    const res6 = await recordPayment(req6 as any, { params: Promise.resolve({ id: createdCustId }) });
    const data6 = await res6.json();

    const custAfterPay = await prisma.customer.findUnique({ where: { id: createdCustId } });
    const outstandingAfterPay = Number(custAfterPay?.outstandingCredit || 0);

    if (res6.status === 201 && outstandingAfterPay === 6000) {
      console.log(`✅ TEST 6 PASSED: Payment of ₹4,900 recorded. Outstanding reduced to ₹${outstandingAfterPay}`);
      passed++;
    } else {
      console.log(`❌ TEST 6 FAILED: Status ${res6.status}, expected outstanding ₹6000, got ₹${outstandingAfterPay}`);
    }

    // -------------------------------------------------------------
    // TEST 7: Verify Customer Ledger
    // -------------------------------------------------------------
    console.log("\n--- TEST 7: Verify Customer Ledger Running Balance ---");
    const req7 = new Request(`http://localhost:3000/api/customers/${createdCustId}`, { method: "GET" });
    const res7 = await getCustomerById(req7 as any, { params: Promise.resolve({ id: createdCustId }) });
    const data7 = await res7.json();

    const ledger = data7.ledger || [];
    const lastLedgerEntry = ledger[ledger.length - 1];

    if (res7.status === 200 && ledger.length >= 2 && lastLedgerEntry && Number(lastLedgerEntry.balance) === 6000) {
      console.log(`✅ TEST 7 PASSED: Customer ledger has ${ledger.length} entries. Final running balance = ₹${lastLedgerEntry.balance}`);
      passed++;
    } else {
      console.log(`❌ TEST 7 FAILED: Status ${res7.status}, ledger:`, ledger);
    }

    // -------------------------------------------------------------
    // TEST 8: Data Persistence Check
    // -------------------------------------------------------------
    console.log("\n--- TEST 8: Data Persistence & Fresh Query Check ---");
    const freshCust = await prisma.customer.findUnique({
      where: { id: createdCustId },
      include: { _count: { select: { sales: true, payments: true, ledger: true } } }
    });

    const freshOutstanding = Number(freshCust?.outstandingCredit || 0);
    const freshAvailable = Number(freshCust?.creditLimit || 0) - freshOutstanding;

    if (freshCust && freshOutstanding === 6000 && freshAvailable === 54000 && freshCust._count.sales === 1 && freshCust._count.payments === 1) {
      console.log(`✅ TEST 8 PASSED: Data persisted across re-query. Sales: ${freshCust._count.sales}, Payments: ${freshCust._count.payments}, Outstanding: ₹${freshOutstanding}, Available Credit: ₹${freshAvailable}`);
      passed++;
    } else {
      console.log(`❌ TEST 8 FAILED: Fresh customer data mismatch:`, freshCust);
    }

    // -------------------------------------------------------------
    // TEST 9: Duplicate Prevention & Safe Delete Rules
    // -------------------------------------------------------------
    console.log("\n--- TEST 9: Duplicate Checks & Safe Delete Constraints ---");

    // 9a: Try duplicate phone
    const req9a = new Request("http://localhost:3000/api/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Duplicate Phone Customer",
        phone: uniquePhone,
      }),
    });
    const res9a = await createCustomer(req9a as any);

    // 9b: Try delete customer with existing transactions
    const req9b = new Request(`http://localhost:3000/api/customers/${createdCustId}`, { method: "DELETE" });
    const res9b = await deleteCustomer(req9b as any, { params: Promise.resolve({ id: createdCustId }) });
    const data9b = await res9b.json();

    if (res9a.status === 400 && res9b.status === 400 && data9b.error.includes("Cannot delete customer")) {
      console.log(`✅ TEST 9 PASSED: Duplicate phone blocked (400) & Deletion with active transactions safely blocked (400)`);
      passed++;
    } else {
      console.log(`❌ TEST 9 FAILED: Dup status: ${res9a.status}, Delete status: ${res9b.status}, data:`, data9b);
    }

  } catch (err: any) {
    console.error("FATAL TEST ERROR:", err);
  } finally {
    console.log("\n=================================================");
    console.log(`   CRM WORKFLOW TEST RESULT: ${passed}/${total} TESTS PASSED`);
    console.log("=================================================\n");
  }
}

testCRMStep23_7()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
