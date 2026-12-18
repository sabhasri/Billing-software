// Server side: find a saved customer by mobile number, and save a new one only once.
import { prisma } from "@/lib/prisma";
import { readMobile } from "@/lib/customerMobile";

// `db` is the shared client or a transaction.
export async function findCustomersByMobile(db: any, storeId: string, digits: string) {
  // Stored numbers may contain spaces or +91, so compare their last 10 digits.
  const rows: { id: string }[] = await db.$queryRaw`
    SELECT id FROM customers
    WHERE store_id = ${storeId}
      AND right(regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), 10) = ${digits}`;
  if (rows.length === 0) return [];
  const customers = await db.customer.findMany({
    where: { id: { in: rows.map(r => r.id) } },
    orderBy: { createdAt: "asc" },
  });
  return customers.filter((c: { phone: string | null }) => readMobile(c.phone).digits === digits);
}

export interface BillCustomer {
  id: string;
  name: string;
  isNew: boolean;
}

/**
 * Must run inside a transaction. The lock makes two counters billing the same new number wait
 * for each other, so only one customer is created. An existing record is never changed.
 * Returns null when the bill should not be linked (inactive, shared by several, or no name).
 */
export async function findOrCreateByMobile(
  tx: any,
  { storeId, digits, name }: { storeId: string; digits: string; name: string | null }
): Promise<BillCustomer | null> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-mobile:${storeId}:${digits}`}))`;

  const matches = await findCustomersByMobile(tx, storeId, digits);
  if (matches.length > 0) {
    const active = matches.filter((c: { status: string }) => c.status === "Active");
    return active.length === 1 ? { id: active[0].id, name: active[0].name, isNew: false } : null;
  }
  if (!name) return null;

  const count = await tx.customer.count({ where: { storeId } });
  const customer = await tx.customer.create({
    data: {
      storeId,
      customerCode: `CUST-${String(count + 1).padStart(5, "0")}`,
      name,
      phone: digits,
    },
  });
  return { id: customer.id, name: customer.name, isNew: true };
}

// True when saving the bill should go through findOrCreateByMobile.
export async function needsCustomerLink(storeId: string, digits: string, canCreate: boolean) {
  const matches = await findCustomersByMobile(prisma, storeId, digits);
  if (matches.length > 0) return matches.filter((c: { status: string }) => c.status === "Active").length === 1;
  return canCreate;
}
