const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function main() {
  console.log("Starting database seeding...");

  // 1. Create Default Store
  const store = await prisma.store.create({
    data: {
      name: "BillMaster Enterprise POS",
      businessType: "Retail",
      address: "Sector 5, Rohini, New Delhi, India",
      phone: "+91 98765 43210",
      email: "billing@billmaster.com",
      gstNumber: "07AAAAA1111A1Z1",
      panNumber: "ABCDE1234F",
      currency: "INR (₹)",
      timezone: "IST (UTC+5:30)",
      financialYearStart: "April - March",
    }
  });
  console.log("Created Store:", store.name);

  // 2. Create Default Roles & Permissions
  const defaultRoles = [
    {
      name: "Admin",
      isCustom: false,
      permissions: {
        createMany: {
          data: [
            { category: "Billing", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Inventory", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Products", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Customers", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Suppliers", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Purchases", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Reports", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true },
            { category: "Settings", canView: true, canCreate: true, canEdit: true, canDelete: true, canApprove: true, canExport: true }
          ]
        }
      }
    },
    {
      name: "Manager",
      isCustom: false,
      permissions: {
        createMany: {
          data: [
            { category: "Billing", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Inventory", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Products", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Customers", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Suppliers", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Purchases", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Reports", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: true, canExport: true },
            { category: "Settings", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false }
          ]
        }
      }
    },
    {
      name: "Cashier",
      isCustom: false,
      permissions: {
        createMany: {
          data: [
            { category: "Billing", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false, canExport: true },
            { category: "Inventory", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Products", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Customers", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false, canExport: false },
            { category: "Suppliers", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Purchases", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Reports", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Settings", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false }
          ]
        }
      }
    },
    {
      name: "Inventory Staff",
      isCustom: false,
      permissions: {
        createMany: {
          data: [
            { category: "Billing", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Inventory", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false, canExport: true },
            { category: "Products", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false, canExport: true },
            { category: "Customers", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Suppliers", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false, canExport: true },
            { category: "Purchases", canView: true, canCreate: true, canEdit: true, canDelete: false, canApprove: false, canExport: true },
            { category: "Reports", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false },
            { category: "Settings", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false }
          ]
        }
      }
    },
    {
      name: "Accountant",
      isCustom: false,
      permissions: {
        createMany: {
          data: [
            { category: "Billing", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Inventory", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Products", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Customers", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Suppliers", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Purchases", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Reports", canView: true, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: true },
            { category: "Settings", canView: false, canCreate: false, canEdit: false, canDelete: false, canApprove: false, canExport: false }
          ]
        }
      }
    }
  ];

  const roleMap = {};
  for (const roleData of defaultRoles) {
    const role = await prisma.role.create({
      data: {
        storeId: store.id,
        name: roleData.name,
        isCustom: roleData.isCustom,
        permissions: roleData.permissions
      }
    });
    roleMap[roleData.name] = role.id;
    console.log(`Created Role: ${role.name}`);
  }

  // 3. Create Default User (S. Sharma as Admin)
  const user = await prisma.user.create({
    data: {
      storeId: store.id,
      roleId: roleMap["Admin"],
      name: "S. Sharma",
      email: "sharma@billmaster.com",
      passwordHash: "admin123", // mock password hash
      status: "Active",
      lastLogin: new Date()
    }
  });
  console.log("Created Admin User:", user.name);

  // 4. Create Default Warehouse ("Main Store")
  const warehouse = await prisma.warehouse.create({
    data: {
      storeId: store.id,
      name: "Main Store",
      location: "Retail Floor",
      managerName: "S. Sharma",
      phone: "+91 98765 43210",
      capacity: 10000,
      isDefault: true,
      status: "Active"
    }
  });
  console.log("Created Default Warehouse:", warehouse.name);

  // 5. Create Default Categories
  const defaultCategories = ["Hardware", "Electrical", "Paints", "Plumbing", "General"];
  for (const catName of defaultCategories) {
    await prisma.category.create({
      data: {
        storeId: store.id,
        name: catName,
        description: `${catName} product segment`,
        status: "Active"
      }
    });
  }
  console.log("Created Default Categories:", defaultCategories.join(", "));

  // 6. Create Settings
  const settingsData = [
    { key: "gst_enabled", value: "true" },
    { key: "invoice_prefix", value: "BM" }
  ];
  for (const setItem of settingsData) {
    await prisma.setting.create({
      data: {
        storeId: store.id,
        key: setItem.key,
        value: setItem.value
      }
    });
  }
  console.log("Created Default Settings");

  console.log("Database seeding completed successfully!");
}

main()
  .catch((e) => {
    console.error("Error during database seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });