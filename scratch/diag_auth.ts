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

async function diagnoseAuth() {
  const { prisma } = await import("../src/lib/prisma");
  const { verifyPassword, hashPassword } = await import("../src/lib/auth");

  console.log("=================================================");
  console.log("   DIAGNOSING BILLMASTER AUTHENTICATION ENGINE   ");
  console.log("=================================================\n");

  try {
    // 1. Check Store
    const store = await prisma.store.findFirst();
    console.log("[STORE]:", store ? `${store.name} (ID: ${store.id})` : "NO STORE FOUND!");

    // 2. Query All Users
    const users = await prisma.user.findMany({
      include: {
        role: true,
        store: true,
      }
    });

    console.log(`\n[USERS FOUND IN POSTGRESQL]: (${users.length} users total)`);
    for (const u of users) {
      console.log(` - ID: ${u.id} | Email: ${u.email} | Name: ${u.name} | Role: ${u.role?.name || "No Role"} | Status: ${u.status}`);
      console.log(`   Password Hash: ${u.passwordHash}`);
      
      // Test password matching for "admin@123" and "admin123"
      const matchAdmin123 = await verifyPassword("admin123", u.passwordHash);
      const matchAdminAt123 = await verifyPassword("admin@123", u.passwordHash);
      console.log(`   Matches 'admin123': ${matchAdmin123} | Matches 'admin@123': ${matchAdminAt123}`);
    }

    // 3. Test Session creation
    if (users.length > 0) {
      const admin = users.find(u => u.email.toLowerCase() === "admin@pos.com") || users[0];
      console.log(`\n[TESTING SESSION CREATION FOR ${admin.email}]...`);
      const session = await prisma.session.create({
        data: {
          userId: admin.id,
          refreshTokenHash: "test_hash",
          device: "Desktop",
          browser: "Node.js",
          os: "Windows",
          ipAddress: "127.0.0.1",
          location: "Localhost",
          rememberMe: false,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000)
        }
      });
      console.log(`[SESSION CREATED SUCCESSFULLY]: ID: ${session.id}`);

      // Clean up test session
      await prisma.session.delete({ where: { id: session.id } });
      console.log("[SESSION CLEANED UP SUCCESSFULLY]");
    }

  } catch (err: any) {
    console.error("\n[DIAGNOSTIC ERROR]:", err);
  }
}

diagnoseAuth()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
