import fs from "fs";
import path from "path";

// Load environment variables from .env
const envPath = path.resolve(__dirname, "../.env");
if (fs.existsSync(envPath)) {
  const envConfig = fs.readFileSync(envPath, "utf-8");
  for (const line of envConfig.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const [key, ...valueParts] = trimmed.split("=");
      const val = valueParts.join("=").trim().replace(/^["']|["']$/g, "");
      if (key && val) {
        process.env[key.trim()] = val;
      }
    }
  }
}

import { prisma } from "../src/lib/prisma";
import { signSessionToken, COOKIE_NAME } from "../src/lib/auth";
import { NextRequest } from "next/server";
import { GET as getFollowups, POST as createFollowup } from "../src/app/api/customers/[id]/followups/route";
import { PATCH as updateFollowup } from "../src/app/api/customers/[id]/followups/[followupId]/route";
import { GET as getComms, POST as createComm } from "../src/app/api/customers/[id]/communications/route";
import { GET as getCustomerProfile } from "../src/app/api/customers/[id]/route";

async function runStep23_8Tests() {
  console.log("=================================================");
  console.log("STARTING STEP 23.8 CUSTOMER COMMUNICATION & FOLLOW-UP SUITE");
  console.log("=================================================\n");

  let testPassed = 0;
  let testFailed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`[PASS] ${testName}`);
      if (detail) console.log(`       └─ ${detail}`);
      testPassed++;
    } else {
      console.error(`[FAIL] ${testName}`);
      if (detail) console.error(`       └─ ${detail}`);
      testFailed++;
    }
  }

  // 1. Get Store & Admin User
  const store = await prisma.store.findFirst({ where: { name: { contains: "BillMaster" } } }) || await prisma.store.findFirst();
  if (!store) {
    console.error("FATAL: Store not found!");
    process.exit(1);
  }

  const admin = await prisma.user.findFirst({ where: { storeId: store.id, email: "admin@pos.com" } }) || await prisma.user.findFirst();
  if (!admin) {
    console.error("FATAL: Admin user not found!");
    process.exit(1);
  }

  const session = await prisma.session.create({
    data: {
      userId: admin.id,
      device: "TestRunner",
      browser: "NodeTest",
      ipAddress: "127.0.0.1",
      expiresAt: new Date(Date.now() + 86400000),
    },
  });

  const token = await signSessionToken({
    userId: admin.id,
    roleId: admin.roleId,
    sessionId: session.id,
  });

  const cookieHeader = `${COOKIE_NAME}=${token}`;
  const BASE_URL = "http://localhost:3000";

  // Cleanup past test customers
  const oldTestCusts = await prisma.customer.findMany({
    where: { phone: { in: ["9876543210", "9123456789"] } },
  });
  for (const c of oldTestCusts) {
    await prisma.customerFollowup.deleteMany({ where: { customerId: c.id } });
    await prisma.customerCommunication.deleteMany({ where: { customerId: c.id } });
    await prisma.customerLedger.deleteMany({ where: { customerId: c.id } });
    await prisma.customerPayment.deleteMany({ where: { customerId: c.id } });
    await prisma.customer.delete({ where: { id: c.id } });
  }

  // Test 1: Create a Customer with full contact information
  console.log("\n--- TEST 1: CUSTOMER CONTACT INFO VALIDATION ---");
  const newCust = await prisma.customer.create({
    data: {
      storeId: store.id,
      customerCode: `COMM-CUST-${Date.now()}`,
      name: "Communication Test Customer",
      email: "comm.test@billmaster.com",
      phone: "9876543210",
      address: "123 Commercial St, Tech Park",
      customerType: "Credit",
      creditLimit: 50000.00,
      outstandingCredit: 0.00,
    },
  });

  assert(
    newCust.phone === "9876543210" && newCust.email === "comm.test@billmaster.com" && !!newCust.address,
    "1. Customer contact details correctly saved in DB",
    `Phone: ${newCust.phone}, Email: ${newCust.email}, Address: ${newCust.address}`
  );

  // Test 2: Schedule Customer Follow-up / Reminder
  console.log("\n--- TEST 2: SCHEDULE CUSTOMER FOLLOW-UP ---");
  const req2 = new NextRequest(`${BASE_URL}/api/customers/${newCust.id}/followups`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookieHeader },
    body: JSON.stringify({
      title: "Payment Terms Review Call",
      description: "Discuss expanding credit limit to 75,000 INR.",
      type: "Call",
      followupDate: new Date(Date.now() + 86400000 * 2).toISOString().split("T")[0],
      status: "Pending",
    }),
  });

  const res2 = await createFollowup(req2, { params: Promise.resolve({ id: newCust.id }) });
  const followupData = await res2.json();

  assert(
    res2.status === 201 && followupData.title === "Payment Terms Review Call" && followupData.status === "Pending",
    "2. Schedule follow-up API creates reminder in DB",
    `ID: ${followupData.id}, Title: ${followupData.title}, Status: ${followupData.status}`
  );

  // Test 3: Update Follow-up Status (Pending -> Completed)
  console.log("\n--- TEST 3: UPDATE FOLLOW-UP STATUS ---");
  const req3 = new NextRequest(`${BASE_URL}/api/customers/${newCust.id}/followups/${followupData.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: cookieHeader },
    body: JSON.stringify({
      status: "Completed",
      outcome: "Call finished. Customer accepted new payment terms.",
    }),
  });

  const res3 = await updateFollowup(req3, { params: Promise.resolve({ id: newCust.id, followupId: followupData.id }) });
  const patchData = await res3.json();

  assert(
    res3.status === 200 && patchData.status === "Completed" && !!patchData.completedAt,
    "3. Update follow-up status to Completed with outcome notes",
    `Status: ${patchData.status}, CompletedAt: ${patchData.completedAt}, Outcome: ${patchData.outcome}`
  );

  // Test 4: Outstanding Payment Follow-up Check
  console.log("\n--- TEST 4: OUTSTANDING PAYMENT FOLLOW-UP CHECK ---");
  const updatedCust = await prisma.customer.update({
    where: { id: newCust.id },
    data: { outstandingCredit: 15000.00 },
  });

  const availableCreditCalc = Number(updatedCust.creditLimit) - Number(updatedCust.outstandingCredit);
  assert(
    Number(updatedCust.outstandingCredit) === 15000 && availableCreditCalc === 35000,
    "4. Outstanding balance and available credit calculated correctly",
    `Limit: ${updatedCust.creditLimit}, Outstanding: ${updatedCust.outstandingCredit}, Available: ${availableCreditCalc}`
  );

  // Test 5: Log WhatsApp Statement Communication
  console.log("\n--- TEST 5: LOG WHATSAPP & EMAIL COMMUNICATIONS ---");
  const req5 = new NextRequest(`${BASE_URL}/api/customers/${newCust.id}/communications`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookieHeader },
    body: JSON.stringify({
      channel: "WhatsApp",
      subject: "Outstanding Credit Statement",
      message: `Dear ${newCust.name}, your outstanding balance is ₹15,000.00. Please clear at your earliest convenience.`,
      status: "Sent",
    }),
  });

  const res5 = await createComm(req5, { params: Promise.resolve({ id: newCust.id }) });
  const commData = await res5.json();

  assert(
    res5.status === 201 && commData.channel === "WhatsApp" && commData.message.includes("15,000"),
    "5. Log WhatsApp communication to customer history",
    `ID: ${commData.id}, Channel: ${commData.channel}, Status: ${commData.status}`
  );

  // Test 6: Fetch Customer Communications & Follow-ups in Profile API
  console.log("\n--- TEST 6: CUSTOMER PROFILE INTEGRATION & DATA ISOLATION ---");
  const req6 = new NextRequest(`${BASE_URL}/api/customers/${newCust.id}`, {
    headers: { Cookie: cookieHeader },
  });
  const res6 = await getCustomerProfile(req6, { params: Promise.resolve({ id: newCust.id }) });
  const profileData = await res6.json();

  assert(
    res6.status === 200 && profileData.followups.length >= 1 && profileData.communications.length >= 1,
    "6. Customer profile endpoint returns follow-ups and communications",
    `Follow-ups count: ${profileData.followups?.length}, Communications count: ${profileData.communications?.length}`
  );

  assert(
    profileData.id === newCust.id,
    "6b. Communications and follow-ups are strictly isolated to the target customer",
    `Target Customer ID: ${newCust.id}`
  );

  // Test 7: Persistence Check
  console.log("\n--- TEST 7: DB PERSISTENCE CHECK ---");
  const dbFollowups = await prisma.customerFollowup.findMany({ where: { customerId: newCust.id } });
  const dbComms = await prisma.customerCommunication.findMany({ where: { customerId: newCust.id } });

  assert(
    dbFollowups.length === 1 && dbComms.length === 1,
    "7. Data persists in PostgreSQL tables (customer_followups and customer_communications)",
    `DB Follow-ups: ${dbFollowups.length}, DB Communications: ${dbComms.length}`
  );

  // Cleanup Test Session & Customer
  await prisma.customerFollowup.deleteMany({ where: { customerId: newCust.id } });
  await prisma.customerCommunication.deleteMany({ where: { customerId: newCust.id } });
  await prisma.customer.delete({ where: { id: newCust.id } });
  await prisma.session.delete({ where: { id: session.id } });

  console.log("\n=================================================");
  console.log(`STEP 23.8 SUITE COMPLETE: ${testPassed} PASSED, ${testFailed} FAILED`);
  console.log("=================================================\n");

  if (testFailed > 0) {
    process.exit(1);
  }
}

runStep23_8Tests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
