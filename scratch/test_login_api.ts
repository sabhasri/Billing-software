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

async function testLoginRoute() {
  const { POST } = await import("../src/app/api/auth/login/route");

  console.log("=== TESTING POST /api/auth/login ROUTE DIRECTLY ===\n");

  // Test A: Wrong Password ('admin123')
  const reqA = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@pos.com", password: "admin123" })
  });

  const resA = await POST(reqA as any);
  const dataA = await resA.json();
  console.log("[TEST A - 'admin123']: Status =", resA.status, "| Response =", dataA);

  // Test B: Correct Password ('admin@123')
  const reqB = new Request("http://localhost:3000/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@pos.com", password: "admin@123" })
  });

  const resB = await POST(reqB as any);
  const dataB = await resB.json();
  console.log("[TEST B - 'admin@123']: Status =", resB.status, "| Response =", dataB);
}

testLoginRoute()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
