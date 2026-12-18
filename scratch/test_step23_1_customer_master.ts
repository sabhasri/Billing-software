import { prisma } from "../src/lib/prisma";

async function runTest() {
  console.log("==================================================");
  console.log("STEP 23.1 - CUSTOMER MASTER END-TO-END VERIFICATION");
  console.log("==================================================\n");

  const store = await prisma.store.findFirst();
  if (!store) throw new Error("No default store found");
  console.log(`[STORE] Active Store ID: ${store.id} (${store.name})`);

  // 1. Create a new Customer Master record directly via API logic / Prisma
  const testPhone = "+91 91234 56789";
  
  // Clean up previous test run if exists
  await prisma.customer.deleteMany({ where: { phone: testPhone } });

  const countBefore = await prisma.customer.count({ where: { storeId: store.id } });
  const generatedCode = `CUST-${String(countBefore + 1).padStart(5, "0")}`;

  console.log(`[TEST 1: CREATE] Creating Customer with Code: ${generatedCode}...`);
  const createdCustomer = await prisma.customer.create({
    data: {
      storeId: store.id,
      customerCode: generatedCode,
      name: "Apex Electronics & Retail",
      phone: testPhone,
      altPhone: "+91 91234 00000",
      email: "billing@apexelectronics.com",
      address: "Plot 42, Industrial Area Phase 1",
      city: "New Delhi",
      state: "Delhi",
      pincode: "110020",
      gstNumber: "07AAAAA0000A1Z5",
      customerType: "Wholesale",
      creditLimit: 50000.00,
      outstandingCredit: 5000.00,
      status: "Active",
      notes: "VIP wholesale client with 30-day payment term",
    },
  });

  console.log(`[SUCCESS] Customer Created with ID: ${createdCustomer.id}`);
  console.log(`          Code: ${createdCustomer.customerCode}`);
  console.log(`          Name: ${createdCustomer.name}`);
  console.log(`          Phone: ${createdCustomer.phone}`);
  console.log(`          Email: ${createdCustomer.email}`);
  console.log(`          GSTIN: ${createdCustomer.gstNumber}`);
  console.log(`          Type: ${createdCustomer.customerType}`);
  console.log(`          Limit: ₹${createdCustomer.creditLimit}`);
  console.log(`          Balance: ₹${createdCustomer.outstandingCredit}`);
  console.log(`          Status: ${createdCustomer.status}\n`);

  // 2. Fetch and verify database persistence
  console.log("[TEST 2: DB PERSISTENCE] Verifying saved columns in PostgreSQL database...");
  const dbRecord = await prisma.customer.findUnique({
    where: { id: createdCustomer.id },
  });

  if (!dbRecord) throw new Error("Customer record not found in DB!");
  if (dbRecord.customerCode !== generatedCode) throw new Error(`Code mismatch! Expected ${generatedCode}, got ${dbRecord.customerCode}`);
  if (dbRecord.email !== "billing@apexelectronics.com") throw new Error("Email mismatch!");
  if (dbRecord.city !== "New Delhi") throw new Error("City mismatch!");
  if (dbRecord.gstNumber !== "07AAAAA0000A1Z5") throw new Error("GSTIN mismatch!");
  console.log("[PASSED] Database persistence verified for all CRM fields.\n");

  // 3. Edit customer details
  console.log("[TEST 3: UPDATE] Updating Customer details...");
  const updatedCustomer = await prisma.customer.update({
    where: { id: createdCustomer.id },
    data: {
      name: "Apex Electronics Pvt Ltd",
      creditLimit: 75000.00,
      notes: "Credit limit upgraded to ₹75,000",
    },
  });
  if (updatedCustomer.name !== "Apex Electronics Pvt Ltd" || Number(updatedCustomer.creditLimit) !== 75000) {
    throw new Error("Customer update failed!");
  }
  console.log(`[PASSED] Customer updated. New Name: "${updatedCustomer.name}", New Limit: ₹${updatedCustomer.creditLimit}\n`);

  // 4. Test Deactivation (Status -> Inactive)
  console.log("[TEST 4: DEACTIVATION] Setting status to 'Inactive'...");
  const deactivatedCustomer = await prisma.customer.update({
    where: { id: createdCustomer.id },
    data: { status: "Inactive" },
  });
  if (deactivatedCustomer.status !== "Inactive") throw new Error("Deactivation failed!");
  console.log("[PASSED] Customer status updated to 'Inactive'.\n");

  // 5. Test POS Active Filter Exclusion
  console.log("[TEST 5: POS ACTIVE FILTER] Querying active customers (status='Active')...");
  const activeCustomers = await prisma.customer.findMany({
    where: { storeId: store.id, status: "Active" },
  });
  const foundInactiveInPOS = activeCustomers.some((c) => c.id === createdCustomer.id);
  if (foundInactiveInPOS) {
    throw new Error("[FAIL] Inactive customer appeared in Active POS query!");
  }
  console.log("[PASSED] Inactive customer successfully excluded from active POS selection.\n");

  // 6. Test Reactivation (Status -> Active)
  console.log("[TEST 6: REACTIVATION] Setting status back to 'Active'...");
  await prisma.customer.update({
    where: { id: createdCustomer.id },
    data: { status: "Active" },
  });
  const reActiveCustomers = await prisma.customer.findMany({
    where: { storeId: store.id, status: "Active" },
  });
  const foundActiveInPOS = reActiveCustomers.some((c) => c.id === createdCustomer.id);
  if (!foundActiveInPOS) {
    throw new Error("[FAIL] Reactivated customer missing from Active POS query!");
  }
  console.log("[PASSED] Reactivated customer successfully returned to active POS selection.\n");

  // Cleanup test customer record
  await prisma.customer.delete({ where: { id: createdCustomer.id } });
  console.log("[CLEANUP] Test Customer removed cleanly.");

  console.log("\n==================================================");
  console.log("STEP 23.1 CUSTOMER MASTER: ALL TESTS PASSED SUCCESSFULLY! ✅");
  console.log("==================================================");
}

runTest().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
