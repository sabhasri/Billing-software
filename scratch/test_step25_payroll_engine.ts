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
import { PayrollEngine } from "../src/lib/payroll/PayrollEngine";
import { PayslipDeliveryService } from "../src/lib/services/PayslipDeliveryService";

// Far-future, distinctive test period so it never collides with real payroll data
const TEST_MONTH = 1;
const TEST_YEAR = 2099;

async function runStep25PayrollEngineTestSuite() {
  console.log("=================================================");
  console.log("STARTING STEP 25 PAYROLL MODULE TEST SUITE");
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

  const store = await prisma.store.findFirst();
  if (!store) {
    console.error("FATAL: Store not found!");
    process.exit(1);
  }

  const admin = await prisma.user.findFirst({ where: { storeId: store.id, role: { name: "Admin" } } });
  if (!admin) {
    console.error("FATAL: No Admin user found to act as payroll processor!");
    process.exit(1);
  }

  // Find or create test employee
  let emp = await prisma.user.findFirst({ where: { storeId: store.id, email: "test25.payroll@example.com" } });
  if (!emp) {
    const role = await prisma.role.findFirst({ where: { storeId: store.id } });
    emp = await prisma.user.create({
      data: {
        storeId: store.id,
        roleId: role!.id,
        name: "Test Payroll Employee",
        email: "test25.payroll@example.com",
        phone: "9876543230",
        employeeCode: "EMP-P25-1",
        passwordHash: "dummyhash123",
        department: "Sales",
        designation: "Executive",
        status: "Active",
      } as any,
    });
  }

  // --- CLEANUP: remove any prior test-period payroll run for this employee ---
  const priorRun = await prisma.payrollRun.findUnique({ where: { storeId_month_year: { storeId: store.id, month: TEST_MONTH, year: TEST_YEAR } } });
  if (priorRun) {
    await prisma.ledgerEntry.deleteMany({ where: { referenceType: { in: ["PayrollRun", "Payslip"] }, referenceId: { in: [priorRun.id, ...(await prisma.payslip.findMany({ where: { payrollRunId: priorRun.id }, select: { id: true } })).map(p => p.id)] } } });
    await prisma.payrollRun.delete({ where: { id: priorRun.id } }); // cascades payslips + delivery logs
  }
  await prisma.attendance.deleteMany({ where: { userId: emp.id, date: { gte: new Date(Date.UTC(TEST_YEAR, TEST_MONTH - 1, 1)), lte: new Date(Date.UTC(TEST_YEAR, TEST_MONTH - 1, 31)) } } });

  // --- SETUP: known Salary Structure for the test employee ---
  await prisma.salaryStructure.updateMany({ where: { userId: emp.id, status: "Active" }, data: { status: "Historical", effectiveTo: new Date("2098-12-31") } });
  const basic = 20000;
  const hra = 8000;
  const allowances = 2000;
  const expectedGross = basic + hra + allowances; // 30000

  await prisma.salaryStructure.create({
    data: {
      storeId: store.id,
      userId: emp.id,
      effectiveFrom: new Date("2099-01-01"),
      basicSalary: basic,
      hra,
      allowances,
      otherEarnings: 0,
      grossSalary: expectedGross,
      pfDeduction: 0,
      profTaxDeduction: 0,
      otherDeductions: 0,
      totalDeductions: 0,
      netSalary: expectedGross,
      status: "Active",
    },
  });

  // --- SETUP: deterministic Attendance for the test month (every day marked) ---
  const daysInMonth = new Date(TEST_YEAR, TEST_MONTH, 0).getDate();
  const ABSENT_DAYS = 2;
  const LEAVE_DAYS = 1;
  const PRESENT_DAYS = daysInMonth - ABSENT_DAYS - LEAVE_DAYS;

  for (let d = 1; d <= daysInMonth; d++) {
    const status = d <= PRESENT_DAYS ? "Present" : d <= PRESENT_DAYS + ABSENT_DAYS ? "Absent" : "Leave";
    await prisma.attendance.create({
      data: {
        storeId: store.id,
        userId: emp.id,
        date: new Date(Date.UTC(TEST_YEAR, TEST_MONTH - 1, d)),
        status,
      },
    });
  }

  // --- SETUP: known Payroll Settings (PF 12/12 enabled, flat PT slab, ESI/TDS off) ---
  await prisma.payrollSettings.upsert({
    where: { storeId: store.id },
    update: { pfEnabled: true, pfEmployeeRate: 12, pfEmployerRate: 12, esiEnabled: false, tdsEnabled: false, professionalTaxSlabs: [{ upTo: null, tax: 200 }] as any },
    create: { storeId: store.id, pfEnabled: true, pfEmployeeRate: 12, pfEmployerRate: 12, esiEnabled: false, tdsEnabled: false, professionalTaxSlabs: [{ upTo: null, tax: 200 }] as any },
  });

  // TEST 1 — Run Payroll generates a Draft payslip with correct Gross
  console.log("--- TEST 1: RUN PAYROLL & GROSS CALCULATION ---");
  const runResult = await PayrollEngine.runPayroll(store.id, admin.id, TEST_MONTH, TEST_YEAR);
  const run = await prisma.payrollRun.findUnique({ where: { id: runResult.payrollRun.id }, include: { payslips: true } });
  const slip = run!.payslips.find((p) => p.userId === emp.id);

  assert(!!slip, "1a. Payslip created for test employee");
  assert(
    !!slip && Number(slip.grossEarnings) === expectedGross,
    "1b. Gross Earnings = Basic (₹20,000) + HRA (₹8,000) + Allowances (₹2,000) = ₹30,000",
    `Gross Earnings: ₹${slip?.grossEarnings}`
  );
  assert(run!.status === "Draft", "1c. Payroll run starts in Draft status");

  // TEST 2 — LOP deduction matches per-day rate × absent days
  console.log("\n--- TEST 2: LOSS-OF-PAY (LOP) CALCULATION ---");
  const expectedPerDay = expectedGross / daysInMonth;
  const expectedLop = Number((expectedPerDay * ABSENT_DAYS).toFixed(2));
  assert(
    !!slip && Math.abs(Number(slip.lopDeduction) - expectedLop) < 0.01,
    `2. LOP Deduction = Per-Day Rate (₹${expectedPerDay.toFixed(2)}) × ${ABSENT_DAYS} absent day(s) = ₹${expectedLop}`,
    `Actual LOP: ₹${slip?.lopDeduction}, Days Present: ${slip?.daysPresent}, Days Absent: ${slip?.daysAbsent}, Paid Leave: ${slip?.paidLeaveDays}`
  );

  // TEST 3 — Statutory PF deduction on Basic Salary
  console.log("\n--- TEST 3: STATUTORY PF DEDUCTION ---");
  const expectedPf = Number((basic * 0.12).toFixed(2));
  assert(
    !!slip && Number(slip.pfDeduction) === expectedPf,
    `3. PF Deduction = 12% of Basic Salary (₹${basic}) = ₹${expectedPf}`,
    `Actual PF: ₹${slip?.pfDeduction}`
  );

  // TEST 4 — Professional Tax from configured slab
  console.log("\n--- TEST 4: PROFESSIONAL TAX SLAB LOOKUP ---");
  assert(
    !!slip && Number(slip.professionalTax) === 200,
    "4. Professional Tax = ₹200 (flat slab, no upper bound configured)",
    `Actual PT: ₹${slip?.professionalTax}`
  );

  // TEST 5 — Net Salary = Gross - Total Deductions
  console.log("\n--- TEST 5: NET SALARY CALCULATION ---");
  const expectedTotalDeductions = Number((expectedPf + 200 + expectedLop).toFixed(2));
  const expectedNet = Number((expectedGross - expectedTotalDeductions).toFixed(2));
  assert(
    !!slip && Math.abs(Number(slip.netSalary) - expectedNet) < 0.02,
    `5. Net Salary = Gross (₹${expectedGross}) - Total Deductions (₹${expectedTotalDeductions}) = ₹${expectedNet}`,
    `Actual Net: ₹${slip?.netSalary}, Total Deductions: ₹${slip?.totalDeductions}`
  );

  // TEST 6 — Duplicate run for the same period is rejected
  console.log("\n--- TEST 6: DUPLICATE PAYROLL RUN GUARD ---");
  let duplicateBlocked = false;
  try {
    await PayrollEngine.runPayroll(store.id, admin.id, TEST_MONTH, TEST_YEAR);
  } catch (e: any) {
    duplicateBlocked = /already exists/i.test(e.message);
  }
  assert(duplicateBlocked, "6. Running payroll twice for the same store/month/year throws a clear error");

  // TEST 7 — Finalize posts a balanced GL voucher
  console.log("\n--- TEST 7: FINALIZE POSTS BALANCED GENERAL LEDGER VOUCHER ---");
  const finalizedRun = await PayrollEngine.finalizePayrollRun(run!.id, admin.id);
  const runVoucherLines = await prisma.ledgerEntry.findMany({ where: { referenceType: "PayrollRun", referenceId: run!.id } });
  const totalDebit = runVoucherLines.reduce((sum, l) => sum + Number(l.debit), 0);
  const totalCredit = runVoucherLines.reduce((sum, l) => sum + Number(l.credit), 0);

  assert(finalizedRun.status === "Finalized", "7a. Payroll run status becomes Finalized");
  assert(runVoucherLines.length > 0, "7b. General Ledger voucher lines were created for the run", `${runVoucherLines.length} line(s)`);
  assert(
    Math.abs(totalDebit - totalCredit) < 0.01,
    `7c. Double-entry balance holds: Total Debit (₹${totalDebit.toFixed(2)}) = Total Credit (₹${totalCredit.toFixed(2)})`,
  );

  const finalizedSlip = await prisma.payslip.findUnique({ where: { id: slip!.id } });
  assert(finalizedSlip?.status === "Finalized", "7d. Payslip status becomes Finalized after run finalization");

  // TEST 8 — Mark Payslip Paid posts its own balanced clearing voucher
  console.log("\n--- TEST 8: MARK PAYSLIP PAID & GL CLEARING VOUCHER ---");
  const paidSlip = await PayrollEngine.markPayslipPaid(slip!.id, "Bank", "TEST-UTR-25", admin.id);
  const paySlipVoucherLines = await prisma.ledgerEntry.findMany({ where: { referenceType: "Payslip", referenceId: slip!.id } });
  const payDebit = paySlipVoucherLines.reduce((sum, l) => sum + Number(l.debit), 0);
  const payCredit = paySlipVoucherLines.reduce((sum, l) => sum + Number(l.credit), 0);

  assert(paidSlip.status === "Paid", "8a. Payslip status becomes Paid");
  assert(
    Math.abs(payDebit - payCredit) < 0.01 && Math.abs(payDebit - Number(finalizedSlip!.netSalary)) < 0.01,
    `8b. Salary payment voucher balances and clears exactly the Net Salary (₹${finalizedSlip!.netSalary})`,
    `Debit: ₹${payDebit.toFixed(2)}, Credit: ₹${payCredit.toFixed(2)}`
  );

  // TEST 9 — Secure payslip token round-trip
  console.log("\n--- TEST 9: SECURE PAYSLIP TOKEN VERIFICATION ---");
  const token = PayslipDeliveryService.generateSecureToken(slip!.id);
  const validCheck = PayslipDeliveryService.verifySecureToken(slip!.id, token);
  const invalidCheck = PayslipDeliveryService.verifySecureToken(slip!.id, "0000000000000000");

  assert(validCheck === true, "9a. Correct token verifies successfully");
  assert(invalidCheck === false, "9b. Tampered/incorrect token is rejected");

  // TEST 10 — Cannot mark an already-Paid payslip as paid again
  console.log("\n--- TEST 10: PAID PAYSLIP IS TERMINAL ---");
  let secondPaymentBlocked = false;
  try {
    await PayrollEngine.markPayslipPaid(slip!.id, "Bank", "TEST-UTR-25-DUP", admin.id);
  } catch (e: any) {
    secondPaymentBlocked = /Cannot mark payslip/i.test(e.message);
  }
  assert(secondPaymentBlocked, "10. Marking an already-Paid payslip as paid again is rejected");

  // ── SUMMARY ──
  console.log("\n=================================================");
  console.log(`RESULTS: ${testPassed} PASSED, ${testFailed} FAILED (of ${testPassed + testFailed} total)`);
  console.log("=================================================");

  await prisma.$disconnect();
  process.exit(testFailed > 0 ? 1 : 0);
}

runStep25PayrollEngineTestSuite().catch(async (err) => {
  console.error("FATAL TEST SUITE ERROR:", err);
  await prisma.$disconnect();
  process.exit(1);
});
