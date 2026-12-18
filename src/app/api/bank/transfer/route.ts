import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/currentUser";
import { requirePermission } from "@/lib/permissions";
import { createAuditLog } from "@/lib/auditLogger";
import { postVoucherTransaction } from "@/lib/glPostingEngine";
import { z } from "zod";

const transferSchema = z.object({
  fromAccountType: z.enum(["Cash", "Bank"]),
  fromAccountId: z.string().min(1, "Source account is required"),
  toAccountType: z.enum(["Cash", "Bank"]),
  toAccountId: z.string().min(1, "Destination account is required"),
  amount: z.number().positive("Transfer amount must be greater than zero"),
  referenceNumber: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
});

export async function POST(req: NextRequest) {
  try {
    const denied = await requirePermission("banks.transfer");
    if (denied) return denied;

    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });

    const store = user.store || (await prisma.store.findFirst());
    if (!store) return NextResponse.json({ error: "Store not configured" }, { status: 404 });

    const body = await req.json();
    const validation = transferSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Validation failed", details: validation.error.flatten().fieldErrors }, { status: 400 });
    }

    const data = validation.data;

    if (data.fromAccountType === data.toAccountType && data.fromAccountId === data.toAccountId) {
      return NextResponse.json({ error: "Source and destination accounts cannot be the same" }, { status: 400 });
    }

    const year = new Date().getFullYear();
    const count = await prisma.bankTransfer.count({ where: { storeId: store.id } });
    const transferNumber = `TRF-${year}-${String(count + 1).padStart(6, "0")}`;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Check & Deduct Source Account
      if (data.fromAccountType === "Cash") {
        const src = await tx.cashAccount.findUnique({ where: { id: data.fromAccountId } });
        if (!src) throw new Error("Source cash drawer not found");
        if (Number(src.currentBalance) < data.amount) {
          throw new Error(`Insufficient funds in "${src.cashDrawerName}". Current: ₹${Number(src.currentBalance).toFixed(2)}`);
        }
        await tx.cashAccount.update({
          where: { id: data.fromAccountId },
          data: { currentBalance: { decrement: data.amount } },
        });
      } else {
        const src = await tx.bankAccount.findUnique({ where: { id: data.fromAccountId } });
        if (!src) throw new Error("Source bank account not found");
        if (Number(src.currentBalance) < data.amount && src.accountType !== "Overdraft") {
          throw new Error(`Insufficient funds in "${src.bankName} - ${src.accountName}". Current: ₹${Number(src.currentBalance).toFixed(2)}`);
        }
        await tx.bankAccount.update({
          where: { id: data.fromAccountId },
          data: { currentBalance: { decrement: data.amount } },
        });
      }

      // 2. Add to Destination Account
      if (data.toAccountType === "Cash") {
        const dest = await tx.cashAccount.findUnique({ where: { id: data.toAccountId } });
        if (!dest) throw new Error("Destination cash drawer not found");
        await tx.cashAccount.update({
          where: { id: data.toAccountId },
          data: { currentBalance: { increment: data.amount } },
        });
      } else {
        const dest = await tx.bankAccount.findUnique({ where: { id: data.toAccountId } });
        if (!dest) throw new Error("Destination bank account not found");
        await tx.bankAccount.update({
          where: { id: data.toAccountId },
          data: { currentBalance: { increment: data.amount } },
        });
      }

      // 3. Create BankTransfer Record
      const transfer = await tx.bankTransfer.create({
        data: {
          storeId: store.id,
          transferNumber,
          fromAccountType: data.fromAccountType,
          fromAccountId: data.fromAccountId,
          toAccountType: data.toAccountType,
          toAccountId: data.toAccountId,
          amount: data.amount,
          transferDate: new Date(),
          referenceNumber: data.referenceNumber ? data.referenceNumber.trim() : null,
          remarks: data.remarks ? data.remarks.trim() : null,
          status: "Completed",
          createdBy: user.id,
        },
      });

      // 4. Automatic General Ledger Posting (Contra Voucher)
      const debitCode = data.toAccountType === "Bank" ? "1010" : "1000";
      const creditCode = data.fromAccountType === "Bank" ? "1010" : "1000";

      await postVoucherTransaction({
        storeId: store.id,
        userId: user.id,
        voucherNumber: transferNumber,
        voucherType: "Contra",
        referenceType: "Account Transfer",
        referenceId: transfer.id,
        transactionDate: new Date(),
        description: `Fund transfer #${transferNumber} from ${data.fromAccountType} to ${data.toAccountType}`,
        lines: [
          { accountCode: debitCode, debit: data.amount, credit: 0, description: `Debit ${debitCode} Destination` },
          { accountCode: creditCode, debit: 0, credit: data.amount, description: `Credit ${creditCode} Source` },
        ],
        tx,
      });

      await createAuditLog({
        userId: user.id,
        module: "Bank Management",
        action: "Transfer Executed",
        description: `Transferred ₹${data.amount.toFixed(2)} from ${data.fromAccountType} to ${data.toAccountType} (Transfer #${transferNumber})`,
        referenceId: transfer.id,
        tx,
      });

      return transfer;
    });

    return NextResponse.json({
      success: true,
      message: `Fund transfer #${transferNumber} executed and posted to General Ledger.`,
      transfer: result,
    }, { status: 201 });
  } catch (error: any) {
    console.error("POST /api/bank/transfer error:", error);
    return NextResponse.json({ error: error.message || "Failed to execute transfer" }, { status: 400 });
  }
}
