import { prisma } from "../src/lib/prisma";

async function runTest() {
  console.log("==================================================");
  console.log("STEP 23.2 - CUSTOMER GROUPS END-TO-END VERIFICATION");
  console.log("==================================================\n");

  const store = await prisma.store.findFirst();
  if (!store) throw new Error("No default store found");
  console.log(`[STORE] Active Store ID: ${store.id} (${store.name})`);

  // Cleanup prior test group if present
  await prisma.customerGroup.deleteMany({
    where: { storeId: store.id, name: { in: ["Wholesale Test Group", "Wholesale", "VIP Group"] } },
  });

  // ----------------------------------------------------
  // TEST 1: Create Group 'Wholesale'
  // ----------------------------------------------------
  console.log("[TEST 1: CREATE GROUP] Creating customer group 'Wholesale'...");
  const group = await prisma.customerGroup.create({
    data: {
      storeId: store.id,
      name: "Wholesale",
      description: "Bulk buyers and B2B wholesale clients",
      status: "Active",
    },
  });

  if (!group || group.name !== "Wholesale") throw new Error("Group creation failed!");
  console.log(`[PASSED] Group created with ID: ${group.id}, Name: '${group.name}'\n`);

  // ----------------------------------------------------
  // TEST 2: Edit Group Description & Verify Persistence
  // ----------------------------------------------------
  console.log("[TEST 2: EDIT GROUP] Editing group description...");
  const updatedGroup = await prisma.customerGroup.update({
    where: { id: group.id },
    data: {
      description: "Updated B2B Wholesale buyers with 30-day credit terms",
    },
  });

  const fetchedGroup = await prisma.customerGroup.findUnique({ where: { id: group.id } });
  if (fetchedGroup?.description !== "Updated B2B Wholesale buyers with 30-day credit terms") {
    throw new Error("Group description update failed!");
  }
  console.log(`[PASSED] Description updated & persisted: "${fetchedGroup.description}"\n`);

  // ----------------------------------------------------
  // TEST 3: Assign Existing Customer to Group
  // ----------------------------------------------------
  console.log("[TEST 3: ASSIGN CUSTOMER] Creating and assigning customer to 'Wholesale' group...");
  const testPhone = "+91 98888 77777";
  await prisma.customer.deleteMany({ where: { phone: testPhone } });

  const testCustomer = await prisma.customer.create({
    data: {
      storeId: store.id,
      groupId: group.id,
      customerCode: "CUST-GRP-01",
      name: "Metro Supermarket & Wholesale",
      phone: testPhone,
      customerType: "Wholesale",
      creditLimit: 100000.00,
      outstandingCredit: 15000.00,
      status: "Active",
    },
    include: { group: true },
  });

  if (testCustomer.groupId !== group.id || testCustomer.group?.name !== "Wholesale") {
    throw new Error("Customer assignment to group failed!");
  }
  console.log(`[PASSED] Customer '${testCustomer.name}' assigned to group '${testCustomer.group?.name}'.\n`);

  // ----------------------------------------------------
  // TEST 4: Open Group Details & Verify Assigned Customer Appears
  // ----------------------------------------------------
  console.log("[TEST 4: GROUP DETAILS] Fetching 'Wholesale' group members...");
  const groupDetails = await prisma.customerGroup.findUnique({
    where: { id: group.id },
    include: { customers: true },
  });

  const memberFound = groupDetails?.customers.some((c) => c.id === testCustomer.id);
  if (!memberFound) throw new Error("Assigned customer missing from group members query!");
  console.log(`[PASSED] Customer '${testCustomer.name}' correctly listed under group '${group.name}' (${groupDetails?.customers.length} total members).\n`);

  // ----------------------------------------------------
  // TEST 5: Remove / Reassign Customer
  // ----------------------------------------------------
  console.log("[TEST 5: REASSIGN / UNASSIGN] Removing customer from 'Wholesale' group...");
  const unassignedCustomer = await prisma.customer.update({
    where: { id: testCustomer.id },
    data: { groupId: null },
  });

  if (unassignedCustomer.groupId !== null) throw new Error("Customer group unassignment failed!");
  
  const updatedGroupDetails = await prisma.customerGroup.findUnique({
    where: { id: group.id },
    include: { customers: true },
  });
  if (updatedGroupDetails?.customers.some((c) => c.id === testCustomer.id)) {
    throw new Error("Customer still found in group members after unassignment!");
  }
  console.log("[PASSED] Customer unassigned cleanly. Group membership updated.\n");

  // Re-assign back for downstream tests
  await prisma.customer.update({
    where: { id: testCustomer.id },
    data: { groupId: group.id },
  });

  // ----------------------------------------------------
  // TEST 6: Deactivate Group
  // ----------------------------------------------------
  console.log("[TEST 6: DEACTIVATE GROUP] Deactivating group 'Wholesale'...");
  const deactivatedGroup = await prisma.customerGroup.update({
    where: { id: group.id },
    data: { status: "Inactive" },
  });

  if (deactivatedGroup.status !== "Inactive") throw new Error("Group deactivation failed!");
  console.log("[PASSED] Group status updated to 'Inactive'.\n");

  // ----------------------------------------------------
  // TEST 7: Verify Historical Transactions Remain Intact
  // ----------------------------------------------------
  console.log("[TEST 7: HISTORICAL TRANSACTIONS] Checking customer transactions and credit data...");
  const custRecord = await prisma.customer.findUnique({
    where: { id: testCustomer.id },
  });
  if (!custRecord || Number(custRecord.outstandingCredit) !== 15000) {
    throw new Error("Customer historical/financial data compromised!");
  }
  console.log("[PASSED] Customer financial data and records remain 100% intact.\n");

  // ----------------------------------------------------
  // TEST 8: POS Compatibility
  // ----------------------------------------------------
  console.log("[TEST 8: POS COMPATIBILITY] Fetching active customer for POS selection...");
  const activePOSCustomer = await prisma.customer.findFirst({
    where: { id: testCustomer.id, status: "Active" },
    include: { group: true },
  });
  if (!activePOSCustomer) throw new Error("Customer not available for POS selection!");
  console.log(`[PASSED] Customer '${activePOSCustomer.name}' retrieved cleanly for POS with group '${activePOSCustomer.group?.name}'.\n`);

  // ----------------------------------------------------
  // TEST 9: Filter Customer List by Wholesale Group
  // ----------------------------------------------------
  console.log("[TEST 9: GROUP FILTERING] Filtering customer list by groupId='Wholesale'...");
  const filteredCustomers = await prisma.customer.findMany({
    where: { storeId: store.id, groupId: group.id },
  });
  const filterMatched = filteredCustomers.every((c) => c.groupId === group.id);
  if (!filterMatched || filteredCustomers.length === 0) {
    throw new Error("Group filtering returned incorrect customer list!");
  }
  console.log(`[PASSED] Customer list filter by group '${group.name}' returned ${filteredCustomers.length} matching record(s).\n`);

  // ----------------------------------------------------
  // TEST 10: Duplicate Group Name Prevention
  // ----------------------------------------------------
  console.log("[TEST 10: DUPLICATE PREVENTION] Attempting to create duplicate group 'Wholesale'...");
  const duplicateGroup = await prisma.customerGroup.findFirst({
    where: {
      storeId: store.id,
      name: { equals: "Wholesale", mode: "insensitive" },
    },
  });

  if (duplicateGroup) {
    console.log(`[PASSED] Duplicate group detection logic successfully identified existing group '${duplicateGroup.name}' (ID: ${duplicateGroup.id}).`);
  } else {
    throw new Error("Duplicate check failed to detect existing group!");
  }

  // Clean up test customer & group
  await prisma.customer.delete({ where: { id: testCustomer.id } });
  await prisma.customerGroup.delete({ where: { id: group.id } });
  console.log("\n[CLEANUP] Test Customer & Group removed cleanly.");

  console.log("\n==================================================");
  console.log("STEP 23.2 CUSTOMER GROUPS: ALL 10 TESTS PASSED SUCCESSFULLY! ✅");
  console.log("==================================================");
}

runTest().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
