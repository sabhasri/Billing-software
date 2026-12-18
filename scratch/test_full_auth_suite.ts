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

async function runFullAuthSuite() {
  const { POST } = await import("../src/app/api/auth/login/route");
  const { prisma } = await import("../src/lib/prisma");

  console.log("=================================================");
  console.log("     BILLMASTER FULL AUTHENTICATION E2E TEST     ");
  console.log("=================================================\n");

  let passed = 0;
  let total = 5;

  const store = await prisma.store.findFirst();
  if (!store) throw new Error("No store found");

  const adminRole = await prisma.role.findFirst({ where: { storeId: store.id, name: "Admin" } });
  if (!adminRole) throw new Error("No admin role found");

  // -------------------------------------------------------------
  // TEST A: Valid Existing Admin Credentials
  // -------------------------------------------------------------
  console.log("--- TEST A: Valid Admin Credentials (admin@pos.com / admin@123) ---");
  const reqA = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@pos.com", password: "admin@123" })
  });

  const resA = await POST(reqA as any);
  const dataA = await resA.json();
  const cookiesA = resA.headers.get("set-cookie");

  if (resA.status === 200 && dataA.success && dataA.user.email === "admin@pos.com" && cookiesA?.includes("bm_session")) {
    console.log(`✅ TEST A PASSED: Login 200 OK. User: ${dataA.user.name} (${dataA.user.role}). Session Cookie Set.`);
    passed++;
  } else {
    console.log(`❌ TEST A FAILED: Status ${resA.status}, data:`, dataA);
  }

  // Reset failed login counter for admin
  await prisma.user.updateMany({
    where: { email: "admin@pos.com" },
    data: { failedLoginAttempts: 0, lockoutUntil: null }
  });

  // -------------------------------------------------------------
  // TEST B: Wrong Password
  // -------------------------------------------------------------
  console.log("\n--- TEST B: Wrong Password (admin@pos.com / wrongpass) ---");
  const reqB = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@pos.com", password: "wrongpass" })
  });

  const resB = await POST(reqB as any);
  const dataB = await resB.json();

  if (resB.status === 401 && dataB.error.includes("Invalid email or password")) {
    console.log(`✅ TEST B PASSED: Returned 401 with message: "${dataB.error}"`);
    passed++;
  } else {
    console.log(`❌ TEST B FAILED: Status ${resB.status}, data:`, dataB);
  }

  // Reset failed login counter for admin again
  await prisma.user.updateMany({
    where: { email: "admin@pos.com" },
    data: { failedLoginAttempts: 0, lockoutUntil: null }
  });

  // -------------------------------------------------------------
  // TEST C: Unknown Email
  // -------------------------------------------------------------
  console.log("\n--- TEST C: Unknown Email (unknown_test_user@pos.com) ---");
  const reqC = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "unknown_test_user@pos.com", password: "admin@123" })
  });

  const resC = await POST(reqC as any);
  const dataC = await resC.json();

  if (resC.status === 401 && dataC.error === "Invalid email or password") {
    console.log(`✅ TEST C PASSED: Returned 401 with generic error: "${dataC.error}"`);
    passed++;
  } else {
    console.log(`❌ TEST C FAILED: Status ${resC.status}, data:`, dataC);
  }

  // -------------------------------------------------------------
  // TEST D: Inactive User
  // -------------------------------------------------------------
  console.log("\n--- TEST D: Inactive Account ---");
  let inactiveUser = await prisma.user.findFirst({ where: { storeId: store.id, email: "inactive_test@pos.com" } });
  if (!inactiveUser) {
    inactiveUser = await prisma.user.create({
      data: {
        storeId: store.id,
        roleId: adminRole.id,
        name: "Inactive Test User",
        email: "inactive_test@pos.com",
        passwordHash: "$2b$10$U2MZeWF.oaUmErsSw0nRiOUkkKJyivr7yEetKeF3F4nPaRYhe.TKi",
        status: "Inactive",
      }
    });
  }

  const reqD = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "inactive_test@pos.com", password: "admin@123" })
  });

  const resD = await POST(reqD as any);
  const dataD = await resD.json();

  if (resD.status === 403 && dataD.error.includes("account is inactive")) {
    console.log(`✅ TEST D PASSED: Returned 403 with inactive error: "${dataD.error}"`);
    passed++;
  } else {
    console.log(`❌ TEST D FAILED: Status ${resD.status}, data:`, dataD);
  }

  // Clean up inactive test user
  await prisma.user.delete({ where: { id: inactiveUser.id } });

  // -------------------------------------------------------------
  // TEST E: Session Verification in DB
  // -------------------------------------------------------------
  console.log("\n--- TEST E: Session Record Verification ---");
  const sessionRecord = await prisma.session.findFirst({
    where: { userId: "80b376ff-39a8-4c5c-9826-7106e27636ca" },
    orderBy: { createdAt: "desc" }
  });

  if (sessionRecord) {
    console.log(`✅ TEST E PASSED: Session record in PostgreSQL verified (Session ID: ${sessionRecord.id}, Expires: ${sessionRecord.expiresAt.toISOString()})`);
    passed++;
  } else {
    console.log(`❌ TEST E FAILED: No session record found in DB`);
  }

  console.log("\n=================================================");
  console.log(`   AUTH E2E TEST RESULT: ${passed}/${total} TESTS PASSED`);
  console.log("=================================================\n");
}

runFullAuthSuite()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("FATAL ERROR IN SUITE:", err);
    process.exit(1);
  });
