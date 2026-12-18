// POS billing: which saved customer has this mobile number? Reads only.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hasPermission, requirePermission } from "@/lib/permissions";
import { readMobile } from "@/lib/customerMobile";
import { findCustomersByMobile } from "@/lib/customers/byMobile";

export async function GET(req: NextRequest) {
  try {
    const denied = await requirePermission("customers.view");
    if (denied) return denied;

    const mobile = readMobile(req.nextUrl.searchParams.get("phone"));
    if (mobile.status !== "valid") {
      return NextResponse.json({ error: "Enter a valid 10-digit mobile number." }, { status: 400 });
    }

    const store = await prisma.store.findFirst();
    const matches = store ? await findCustomersByMobile(prisma, store.id, mobile.digits) : [];

    return NextResponse.json({
      canCreate: await hasPermission("customers.create"),
      matches: matches.map((c: any) => ({
        id: c.id,
        name: c.name,
        phone: c.phone || "",
        address: c.address || "",
        gstNumber: c.gstNumber || "",
        customerType: c.customerType,
        creditLimit: Number(c.creditLimit),
        outstandingCredit: Number(c.outstandingCredit),
        status: c.status,
        joinedDate: c.joinedDate,
      })),
    });
  } catch (error) {
    console.error("GET Customer lookup error:", error);
    return NextResponse.json({ error: "Could not check this number." }, { status: 500 });
  }
}
