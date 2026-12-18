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
import { InvoiceDeliveryService } from "../src/lib/services/invoiceDeliveryService";

async function runResendInvoiceDeliveryTestSuite() {
  console.log("=================================================");
  console.log("STARTING RESEND & MSG91 BILLMASTER DELIVERY SUITE");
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

  // 1. Get Store & User
  const store = await prisma.store.findFirst({ where: { name: { contains: "BillMaster" } } }) || await prisma.store.findFirst();
  if (!store) {
    console.error("FATAL: Store not found!");
    process.exit(1);
  }

  const user = await prisma.user.findFirst({ where: { storeId: store.id } }) || await prisma.user.findFirst();
  if (!user) {
    console.error("FATAL: User not found!");
    process.exit(1);
  }

  // Cleanup old test data
  const oldCusts = await prisma.customer.findMany({ where: { phone: "9876543299" } });
  for (const c of oldCusts) {
    await prisma.invoiceDelivery.deleteMany({ where: { customerId: c.id } });
    await prisma.customer.delete({ where: { id: c.id } });
  }

  // Test 1: Create Test Customer with Preferred Delivery Method
  console.log("--- TEST 1: CUSTOMER PREFERRED DELIVERY METHOD ---");
  const customer = await prisma.customer.create({
    data: {
      storeId: store.id,
      customerCode: `TEST-CUST-${Date.now()}`,
      name: "Ramesh Kumar",
      phone: "9876543299",
      email: "ramesh.test@m2pnexus.com",
      preferredInvoiceDelivery: "EMAIL",
    },
  });

  assert(
    customer.preferredInvoiceDelivery === "EMAIL",
    "1. Customer preferred delivery method saved as EMAIL",
    `Customer ID: ${customer.id}, Preferred: ${customer.preferredInvoiceDelivery}`
  );

  // Create Test Sale
  const sale = await prisma.sale.create({
    data: {
      storeId: store.id,
      invoiceNumber: `TEST-INV-${Date.now()}`,
      customerId: customer.id,
      customerNameFallback: customer.name,
      customerPhoneFallback: customer.phone,
      customerEmailFallback: customer.email,
      subtotal: 10000.00,
      discountAmount: 0.00,
      cgst: 900.00,
      sgst: 900.00,
      total: 11800.00,
      paymentMode: "UPI",
      userId: user.id,
      status: "Completed",
    },
  });

  // Test 2: Resend Email Provider Credential Validation
  console.log("\n--- TEST 2: RESEND EMAIL PROVIDER CREDENTIAL CHECK ---");
  const emailResult = await InvoiceDeliveryService.sendInvoice(sale.id, "EMAIL");

  if (!process.env.RESEND_API_KEY || process.env.RESEND_API_KEY === "YOUR_RESEND_API_KEY") {
    assert(
      !emailResult.success && Boolean(emailResult.errorMessage?.includes("RESEND_API_KEY")),
      "2. Resend Email returns explicit configuration error when RESEND_API_KEY missing (No fake success)",
      `Error Message: ${emailResult.errorMessage}`
    );
  } else {
    assert(
      emailResult.channel === "EMAIL",
      "2. Resend Email invoice delivery attempted via Resend API (BillMaster <invoice@m2pnexus.com>)",
      `Result Success: ${emailResult.success}, Provider Message ID: ${emailResult.providerMessageId}`
    );
  }

  // Test 3: MSG91 WhatsApp Provider Credential Check
  console.log("\n--- TEST 3: MSG91 WHATSAPP PROVIDER CREDENTIAL CHECK ---");
  const waResult = await InvoiceDeliveryService.sendInvoice(sale.id, "WHATSAPP");

  if (!process.env.MSG91_AUTH_KEY || process.env.MSG91_AUTH_KEY === "YOUR_MSG91_AUTH_KEY") {
    assert(
      !waResult.success && Boolean(waResult.errorMessage?.includes("MSG91 WhatsApp configuration missing")),
      "3. MSG91 WhatsApp returns explicit configuration error when MSG91 credentials missing (No fake success)",
      `Error Message: ${waResult.errorMessage}`
    );
  } else {
    assert(
      waResult.channel === "WHATSAPP",
      "3. MSG91 WhatsApp invoice delivery attempted via Outbound WhatsApp API",
      `Result Success: ${waResult.success}, Provider Message ID: ${waResult.providerMessageId}`
    );
  }

  // Test 4: MSG91 SMS Provider Credential Check
  console.log("\n--- TEST 4: MSG91 SMS PROVIDER CREDENTIAL CHECK ---");
  const smsResult = await InvoiceDeliveryService.sendInvoice(sale.id, "SMS");

  if (!process.env.MSG91_AUTH_KEY || process.env.MSG91_AUTH_KEY === "YOUR_MSG91_AUTH_KEY") {
    assert(
      !smsResult.success && Boolean(smsResult.errorMessage?.includes("MSG91 SMS configuration missing")),
      "4. MSG91 SMS returns explicit configuration error when MSG91 credentials missing (No fake success)",
      `Error Message: ${smsResult.errorMessage}`
    );
  } else {
    assert(
      smsResult.channel === "SMS",
      "4. MSG91 SMS invoice delivery attempted via MSG91 v5 Flow API",
      `Result Success: ${smsResult.success}, Provider Message ID: ${smsResult.providerMessageId}`
    );
  }

  // Test 5: Missing Phone Number Validation
  console.log("\n--- TEST 5: MISSING PHONE NUMBER VALIDATION ---");
  const noPhoneSale = await prisma.sale.create({
    data: {
      storeId: store.id,
      invoiceNumber: `NOPHONE-INV-${Date.now()}`,
      customerNameFallback: "No Phone Customer",
      subtotal: 500.00,
      discountAmount: 0.00,
      cgst: 0.00,
      sgst: 0.00,
      total: 500.00,
      paymentMode: "Cash",
      userId: user.id,
    },
  });

  const missingPhoneRes = await InvoiceDeliveryService.sendInvoice(noPhoneSale.id, "WHATSAPP");
  assert(
    Boolean(!missingPhoneRes.success && missingPhoneRes.errorMessage?.includes("mobile number is missing")),
    "5. WhatsApp/SMS rejected when customer mobile number is missing",
    `Error Message: ${missingPhoneRes.errorMessage}`
  );

  // Test 6: Missing Customer Email Validation Message
  console.log("\n--- TEST 6: MISSING EMAIL ADDRESS VALIDATION ---");
  const missingEmailRes = await InvoiceDeliveryService.sendInvoice(noPhoneSale.id, "EMAIL");
  assert(
    Boolean(!missingEmailRes.success && missingEmailRes.errorMessage?.includes("Customer email address is missing")),
    "6. Email rejected with exact error when customer email address is missing",
    `Error Message: ${missingEmailRes.errorMessage}`
  );

  // Test 7: Resend Functionality & Delivery History Tracking
  console.log("\n--- TEST 7: RESEND FUNCTIONALITY & DELIVERY HISTORY ---");
  await InvoiceDeliveryService.sendInvoice(sale.id, "EMAIL"); // Second send
  const history = await InvoiceDeliveryService.getDeliveryHistory(sale.id);

  assert(
    history.length >= 2,
    "7. Resending creates a new InvoiceDelivery record without overwriting history",
    `Total Delivery Records for Sale ${sale.invoiceNumber}: ${history.length}`
  );

  // Test 8: Security & Token Validation
  console.log("\n--- TEST 8: SECURE INVOICE TOKEN & IDOR PROTECTION ---");
  const validToken = InvoiceDeliveryService.generateSecureToken(sale.id);
  const isValid = InvoiceDeliveryService.verifySecureToken(sale.id, validToken);
  const isInvalid = InvoiceDeliveryService.verifySecureToken(sale.id, "fake_token_12345");

  assert(
    isValid && !isInvalid,
    "8. Cryptographic secure token validation prevents unauthorized IDOR invoice access",
    `Valid Token: ${validToken}, Tampered Token Validated: ${isInvalid}`
  );

  // Cleanup Test Data
  await prisma.invoiceDelivery.deleteMany({ where: { invoiceId: { in: [sale.id, noPhoneSale.id] } } });
  await prisma.sale.delete({ where: { id: sale.id } });
  await prisma.sale.delete({ where: { id: noPhoneSale.id } });
  await prisma.customer.delete({ where: { id: customer.id } });

  console.log("\n=================================================");
  console.log(`RESEND & MSG91 BILLMASTER DELIVERY SUITE: ${testPassed} PASSED, ${testFailed} FAILED`);
  console.log("=================================================\n");

  if (testFailed > 0) {
    process.exit(1);
  }
}

runResendInvoiceDeliveryTestSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
