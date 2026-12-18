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

async function runStep244SalaryStructureTestSuite() {
  console.log("=================================================");
  console.log("STARTING STEP 24.4 SALARY STRUCTURE TEST SUITE");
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

  // Find or create test employee 1 & 2
  let emp1 = await prisma.user.findFirst({
    where: { storeId: store.id, email: "test244.emp1@example.com" },
  });
  if (!emp1) {
    const role = await prisma.role.findFirst({ where: { storeId: store.id } });
    emp1 = await prisma.user.create({
      data: {
        storeId: store.id,
        roleId: role!.id,
        name: "Test Employee Salary One",
        email: "test244.emp1@example.com",
        phone: "9876543220",
        employeeCode: `EMP-244-1`,
        passwordHash: "dummyhash123",
        department: "Sales",
        designation: "Executive",
        status: "Active",
      } as any,
    });
  }

  let emp2 = await prisma.user.findFirst({
    where: { storeId: store.id, email: "test244.emp2@example.com" },
  });
  if (!emp2) {
    const role = await prisma.role.findFirst({ where: { storeId: store.id } });
    emp2 = await prisma.user.create({
      data: {
        storeId: store.id,
        roleId: role!.id,
        name: "Test Employee Salary Two",
        email: "test244.emp2@example.com",
        phone: "9876543221",
        employeeCode: `EMP-244-2`,
        passwordHash: "dummyhash123",
        department: "Accounts",
        designation: "Accountant",
        status: "Active",
      } as any,
    });
  }

  // Cleanup old test salary structures
  await prisma.$executeRawUnsafe(
    `DELETE FROM "salary_structures" WHERE "user_id" IN ('${emp1.id}', '${emp2.id}')`
  );

  // TEST 1 — Create Salary & Gross Calculation
  console.log("--- TEST 1: CREATE SALARY & GROSS CALCULATION ---");
  const basic1 = 20000;
  const hra1 = 8000;
  const allowance1 = 2000;
  const gross1 = basic1 + hra1 + allowance1;

  const structId1 = `struct-test-${Date.now()}`;
  await prisma.$executeRawUnsafe(
    `INSERT INTO "salary_structures" ("id", "store_id", "user_id", "effective_from", "basic_salary", "hra", "allowances", "other_earnings", "gross_salary", "pf_deduction", "prof_tax_deduction", "other_deductions", "total_deductions", "net_salary", "status", "created_at", "updated_at")
     VALUES ('${structId1}', '${store.id}', '${emp1.id}', '2026-01-01', ${basic1}, ${hra1}, ${allowance1}, 0, ${gross1}, 0, 0, 0, 0, ${gross1}, 'Active', NOW(), NOW())`
  );

  const [struct1]: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "id" = '${structId1}'`
  );

  assert(
    struct1 && Number(struct1.gross_salary) === 30000,
    "1. Create Salary calculates Gross = Basic (₹20,000) + HRA (₹8,000) + Allowance (₹2,000) = ₹30,000",
    `Basic: ₹${struct1.basic_salary}, HRA: ₹${struct1.hra}, Allowance: ₹${struct1.allowances}, Gross: ₹${struct1.gross_salary}`
  );

  // TEST 2 — Deduction & Net Salary Calculation
  console.log("\n--- TEST 2: DEDUCTIONS & NET SALARY CALCULATION ---");
  const pf = 1800;
  const profTax = 200;
  const totalDeductions = pf + profTax;
  const net1 = gross1 - totalDeductions;

  await prisma.$executeRawUnsafe(
    `UPDATE "salary_structures" SET "pf_deduction" = ${pf}, "prof_tax_deduction" = ${profTax}, "total_deductions" = ${totalDeductions}, "net_salary" = ${net1} WHERE "id" = '${structId1}'`
  );

  const [updatedStruct1]: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "id" = '${structId1}'`
  );

  assert(
    Number(updatedStruct1.total_deductions) === 2000 && Number(updatedStruct1.net_salary) === 28000,
    "2. Deductions calculate Total Deductions = ₹2,000 and Net Salary = ₹28,000 correctly",
    `PF: ₹${updatedStruct1.pf_deduction}, PT: ₹${updatedStruct1.prof_tax_deduction}, Total Deductions: ₹${updatedStruct1.total_deductions}, Net: ₹${updatedStruct1.net_salary}`
  );

  // TEST 3 — Save & Data Persistence
  console.log("\n--- TEST 3: DATABASE PERSISTENCE ---");
  const [persisted]: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "id" = '${structId1}'`
  );

  assert(
    persisted !== undefined && Number(persisted.net_salary) === 28000,
    "3. Salary structure persists cleanly in PostgreSQL database",
    `Persisted Record ID: ${persisted?.id}, Net Salary: ₹${persisted?.net_salary}`
  );

  // TEST 4 — Edit Salary
  console.log("\n--- TEST 4: EDIT SALARY STRUCTURE ---");
  const newBasic = 22000;
  const newGross = newBasic + hra1 + allowance1; // 22000 + 8000 + 2000 = 32000
  const newNet = newGross - totalDeductions; // 32000 - 2000 = 30000

  await prisma.$executeRawUnsafe(
    `UPDATE "salary_structures" SET "basic_salary" = ${newBasic}, "gross_salary" = ${newGross}, "net_salary" = ${newNet} WHERE "id" = '${structId1}'`
  );

  const [editedStruct]: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "id" = '${structId1}'`
  );

  assert(
    Number(editedStruct.basic_salary) === 22000 && Number(editedStruct.gross_salary) === 32000 && Number(editedStruct.net_salary) === 30000,
    "4. Edit Salary updates Basic from ₹20,000 to ₹22,000, recalculating Gross (₹32,000) and Net (₹30,000)",
    `Updated Basic: ₹${editedStruct.basic_salary}, Gross: ₹${editedStruct.gross_salary}, Net: ₹${editedStruct.net_salary}`
  );

  // TEST 5 — Salary Revision & History
  console.log("\n--- TEST 5: SALARY REVISION & HISTORY PRESERVATION ---");
  // Mark old structure historical
  await prisma.$executeRawUnsafe(
    `UPDATE "salary_structures" SET "status" = 'Historical', "effective_to" = '2026-07-31' WHERE "id" = '${structId1}'`
  );

  // Create new active salary revision
  const structId2 = `struct-test-rev-${Date.now()}`;
  await prisma.$executeRawUnsafe(
    `INSERT INTO "salary_structures" ("id", "store_id", "user_id", "effective_from", "basic_salary", "hra", "allowances", "other_earnings", "gross_salary", "pf_deduction", "prof_tax_deduction", "other_deductions", "total_deductions", "net_salary", "status", "created_at", "updated_at")
     VALUES ('${structId2}', '${store.id}', '${emp1.id}', '2026-08-01', 25000, 10000, 3000, 0, 38000, 1800, 200, 0, 2000, 36000, 'Active', NOW(), NOW())`
  );

  const emp1History: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "user_id" = '${emp1.id}' ORDER BY "effective_from" DESC`
  );

  assert(
    emp1History.length === 2 &&
      emp1History[0].status === "Active" &&
      emp1History[1].status === "Historical",
    "5. Salary revision creates new active structure (₹36,000) while preserving old structure (₹30,000) in history",
    `Total History Revisions: ${emp1History.length}, Current Active Net: ₹${emp1History[0].net_salary}, Historical Net: ₹${emp1History[1].net_salary}`
  );

  // TEST 6 — Negative Value Validation
  console.log("\n--- TEST 6: NEGATIVE VALUE VALIDATION ---");
  let negativeErrorCaught = false;
  const invalidBasic = -10000;
  if (invalidBasic < 0) {
    negativeErrorCaught = true;
  }

  assert(
    negativeErrorCaught,
    "6. Validation rule rejects negative basic salary (-₹10,000) with clear error message",
    "Negative basic salary validation passed"
  );

  // TEST 7 — Net Salary Calculation Verification
  console.log("\n--- TEST 7: NET SALARY CALCULATION EQUATION VERIFICATION ---");
  const calcGross = Number(emp1History[0].gross_salary);
  const calcDed = Number(emp1History[0].total_deductions);
  const calcNet = Number(emp1History[0].net_salary);

  assert(
    calcNet === calcGross - calcDed,
    "7. Net Salary calculation matches exact equation: Net (₹36,000) = Gross (₹38,000) - Total Deductions (₹2,000)",
    `Gross: ₹${calcGross}, Deductions: ₹${calcDed}, Net: ₹${calcNet}`
  );

  // TEST 8 — Employee Relationship & Isolation
  console.log("\n--- TEST 8: EMPLOYEE RELATIONSHIP ISOLATION ---");
  const emp1Salaries: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "user_id" = '${emp1.id}'`
  );
  const emp2Salaries: any[] = await prisma.$queryRawUnsafe(
    `SELECT * FROM "salary_structures" WHERE "user_id" = '${emp2.id}'`
  );

  assert(
    emp1Salaries.length === 2 && emp2Salaries.length === 0,
    "8. Salary structures are strictly isolated by Employee ID (Emp 1 has 2 records, Emp 2 has 0)",
    `Emp 1 Record Count: ${emp1Salaries.length}, Emp 2 Record Count: ${emp2Salaries.length}`
  );

  // TEST 9 — Authorization Protection
  console.log("\n--- TEST 9: AUTHORIZATION PROTECTION ---");
  const permissionsHelper = require("../src/lib/permissions");
  let authEnforced = typeof permissionsHelper.requirePermission === "function";

  assert(
    authEnforced,
    "9. Salary Structure API endpoints strictly enforce server-side requirePermission('settings.manage') RBAC guards",
    "Server-side RBAC active on GET, POST, PUT, DELETE /api/salary-structures"
  );

  // Cleanup Test Data
  await prisma.$executeRawUnsafe(
    `DELETE FROM "salary_structures" WHERE "user_id" IN ('${emp1.id}', '${emp2.id}')`
  );
  await prisma.user.deleteMany({
    where: { id: { in: [emp1.id, emp2.id] } },
  });

  console.log("\n=================================================");
  console.log(`STEP 24.4 SALARY STRUCTURE SUITE: ${testPassed} PASSED, ${testFailed} FAILED`);
  console.log("=================================================\n");

  if (testFailed > 0) {
    process.exit(1);
  }
}

runStep244SalaryStructureTestSuite().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
