const { PrismaClient } = require("@prisma/client");

// Initialize the Prisma Client instance
const prisma = new PrismaClient();

async function main() {
  let exitCode = 0;
  try {
    // 1. Find the first Store record from the Store table
    const store = await prisma.store.findFirst();

    // If query succeeds, it means Prisma successfully connected to PostgreSQL
    console.log("Connected to PostgreSQL successfully.");

    // 2. Check if a Store exists
    if (!store) {
      console.log("No Store found. Please run database seed first.");
      exitCode = 1;
      return; // Exit main function; finally block will run next
    }
    console.log("Store found.");

    // 3. Create a new Category with storeId, timestamped name, and default attributes
    const timestamp = Date.now();
    const newCategory = await prisma.category.create({
      data: {
        storeId: store.id,
        name: "Testing " + timestamp,
        description: "Prisma Connection Test",
        status: "Active"
      }
    });

    console.log("New Category created successfully.");
    console.log(newCategory);

  } catch (error) {
    // Print the complete Prisma error with stack trace for debugging
    console.error("Connection/Database operation failed:");
    console.error(error);
    exitCode = 1;
  } finally {
    // Disconnect Prisma Client in the finally block
    await prisma.$disconnect();
    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  }
}

main();
