import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { hasPermission } from "@/lib/permissions";

export interface POSWarehouseItem {
  id: string;
  name: string;
  isDefault: boolean;
  status: string;
}

export interface InitialPOSData {
  currentUser: any;
  canView: boolean;
  store: {
    name: string;
    gstNumber: string;
  };
  settings: {
    invoicePrefix: string;
    gstEnabled: boolean;
  };
  categories: string[];
  products: any[];
  customers: any[];
  invoices: any[];
  warehouses: POSWarehouseItem[];
  warehouseStock: Record<string, Record<string, number>>;
  defaultWarehouseName: string;
  autoSelectedSource: string;
}

/**
 * High-Performance Server-Side POS Data Loader.
 * Preloads all required billing data in parallel via Promise.all()
 * directly from PostgreSQL before the Billing page renders.
 */
export async function getInitialPOSData(): Promise<InitialPOSData> {
  const currentUser = await getCurrentUser();
  const canView = currentUser ? await hasPermission("billing.view") : false;

  if (!currentUser || !canView) {
    return {
      currentUser,
      canView: !!canView,
      store: { name: "BillMaster Enterprise POS", gstNumber: "07AAAAA1111A1Z1" },
      settings: { invoicePrefix: "BM-2026", gstEnabled: true },
      categories: ["Hardware", "Electrical", "Paints", "Plumbing", "General"],
      products: [],
      customers: [],
      invoices: [],
      warehouses: [],
      warehouseStock: {},
      defaultWarehouseName: "",
      autoSelectedSource: "",
    };
  }

  // 1. Retrieve or initialize store
  let store = await prisma.store.findFirst();
  if (!store) {
    store = await prisma.store.create({
      data: {
        name: "BillMaster Enterprise POS",
        address: "Sector 5, Rohini, Delhi",
        phone: "+91 98765 43210",
        email: "billing@billmaster.com",
      },
    });
  }

  // 2. Execute parallel database queries for max performance (0 sequential round-trips)
  const [
    dbSettings,
    dbProducts,
    dbCategories,
    dbCustomers,
    dbSales,
    dbWarehouses,
    dbInventory,
  ] = await Promise.all([
    prisma.setting.findMany({
      where: { storeId: store.id },
      select: { key: true, value: true },
    }),
    prisma.product.findMany({
      where: { storeId: store.id, status: "Active" },
      select: {
        id: true,
        name: true,
        sku: true,
        brand: true,
        barcode: true,
        manufacturerBarcode: true,
        internalBarcode: true,
        barcodes: { select: { code: true, packSize: true } },
        purchasePrice: true,
        sellingPrice: true,
        gstRate: true,
        minStock: true,
        unit: true,
        status: true,
        imageUrl: true,
        category: { select: { name: true } },
      },
      orderBy: { name: "asc" },
    }),
    prisma.category.findMany({
      where: { storeId: store.id, status: "Active" },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.customer.findMany({
      where: { storeId: store.id },
      select: {
        id: true,
        name: true,
        phone: true,
        address: true,
        gstNumber: true,
        customerType: true,
        creditLimit: true,
        outstandingCredit: true,
        status: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.sale.findMany({
      where: { storeId: store.id },
      take: 50,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        invoiceNumber: true,
        date: true,
        customerNameFallback: true,
        customerPhoneFallback: true,
        subtotal: true,
        discountAmount: true,
        cgst: true,
        sgst: true,
        total: true,
        paymentMode: true,
        items: {
          select: {
            quantity: true,
            discountPercent: true,
            sellingPrice: true,
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                barcode: true,
                purchasePrice: true,
                sellingPrice: true,
                gstRate: true,
                minStock: true,
                unit: true,
                status: true,
              },
            },
          },
        },
      },
    }),
    prisma.warehouse.findMany({
      where: { storeId: store.id, status: "Active" },
      select: {
        id: true,
        name: true,
        isDefault: true,
        status: true,
      },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    }),
    prisma.inventory.findMany({
      where: { warehouse: { storeId: store.id } },
      select: {
        productId: true,
        currentStock: true,
        warehouse: { select: { name: true } },
      },
    }),
  ]);

  // 3. Format settings map
  const settingsObj: Record<string, string> = {};
  dbSettings.forEach((s) => (settingsObj[s.key] = s.value));

  // 4. Format warehouse stock map: productId -> warehouseName -> currentStock
  const stockMap: Record<string, Record<string, number>> = {};
  dbInventory.forEach((item) => {
    if (!stockMap[item.productId]) {
      stockMap[item.productId] = {};
    }
    if (item.warehouse?.name) {
      stockMap[item.productId][item.warehouse.name] = item.currentStock;
    }
  });

  // 5. Map products list
  const products = dbProducts.map((p) => ({
    id: p.id,
    name: p.name,
    sku: p.sku,
    brand: p.brand || "",
    barcode: p.barcode || "",
    manufacturerBarcode: p.manufacturerBarcode || "",
    internalBarcode: p.internalBarcode || "",
    barcodes: p.barcodes,
    category: p.category?.name || "General",
    purchasePrice: Number(p.purchasePrice),
    sellingPrice: Number(p.sellingPrice),
    gstRate: Number(p.gstRate),
    stock: 0,
    minStock: p.minStock,
    unit: p.unit,
    status: p.status,
    imageUrl: p.imageUrl || null,
  }));

  // 6. Map warehouses list
  const warehouses: POSWarehouseItem[] = dbWarehouses.map((w) => ({
    id: w.id,
    name: w.name,
    isDefault: w.isDefault,
    status: w.status,
  }));

  // 7. Resolve instant default warehouse
  let defaultWarehouseName = "";
  let autoSelectedSource = "";

  if (currentUser?.defaultWarehouse?.name && warehouses.some((w) => w.name === currentUser.defaultWarehouse?.name)) {
    defaultWarehouseName = currentUser.defaultWarehouse.name;
    autoSelectedSource = "User Default";
  } else if (currentUser?.defaultWarehouseId) {
    const matched = warehouses.find((w) => w.id === currentUser.defaultWarehouseId);
    if (matched) {
      defaultWarehouseName = matched.name;
      autoSelectedSource = "User Default";
    }
  }

  if (!defaultWarehouseName) {
    const storeDefault = warehouses.find((w) => w.isDefault);
    if (storeDefault) {
      defaultWarehouseName = storeDefault.name;
      autoSelectedSource = "Store Default";
    } else if (warehouses.length > 0) {
      defaultWarehouseName = warehouses[0].name;
      autoSelectedSource = "Auto Selected";
    }
  }

  // 8. Map sales invoices
  const invoices = dbSales.map((s) => ({
    id: s.id,
    invoiceNo: s.invoiceNumber,
    date: new Date(s.date).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
    customerName: s.customerNameFallback || "Walk-in Customer",
    customerPhone: s.customerPhoneFallback || "",
    subtotal: Number(s.subtotal),
    discountAmount: Number(s.discountAmount),
    cgst: Number(s.cgst),
    sgst: Number(s.sgst),
    total: Number(s.total),
    paymentMode: s.paymentMode as any,
    items: s.items.map((i: any) => ({
      product: {
        id: i.product.id,
        name: i.product.name,
        sku: i.product.sku,
        barcode: i.product.barcode || "",
        category: "General",
        purchasePrice: Number(i.product.purchasePrice),
        sellingPrice: Number(i.sellingPrice),
        gstRate: Number(i.product.gstRate),
        stock: 0,
        minStock: i.product.minStock,
        unit: i.product.unit,
        status: i.product.status,
      },
      quantity: i.quantity,
      discountPercent: Number(i.discountPercent),
    })),
  }));

  // 9. Map customers list
  const customers = dbCustomers.map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone || "",
    address: c.address || "",
    gstNumber: c.gstNumber || "",
    type: (c.customerType || "Retail") as any,
    creditLimit: Number(c.creditLimit),
    outstandingCredit: Number(c.outstandingCredit),
    totalPurchases: 0,
    totalPaid: 0,
    lastPurchaseDate: "",
    status: (c.status || "Active") as any,
    joinedDate: new Date().toISOString(),
  }));

  const categoryNames = dbCategories.map((c) => c.name);
  if (categoryNames.length === 0) {
    categoryNames.push("Hardware", "Electrical", "Paints", "Plumbing", "General");
  }

  return {
    currentUser,
    canView: true,
    store: {
      name: store.name,
      gstNumber: store.gstNumber || "07AAAAA1111A1Z1",
    },
    settings: {
      invoicePrefix: settingsObj.invoicePrefix || "BM-2026",
      gstEnabled: settingsObj.gstEnabled !== "false",
    },
    categories: categoryNames,
    products,
    customers,
    invoices,
    warehouses,
    warehouseStock: stockMap,
    defaultWarehouseName,
    autoSelectedSource,
  };
}
