import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/permissions";
import { PayslipDeliveryService } from "@/lib/services/PayslipDeliveryService";
import { z } from "zod";

const sendSchema = z.object({
  channel: z.enum(["WHATSAPP", "SMS", "EMAIL"]),
  recipientOverride: z.string().optional().nullable(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const denied = await requirePermission("payroll.view");
    if (denied) return denied;

    const { id } = await params;
    const body = await req.json();
    const validation = sendSchema.safeParse(body);
    if (!validation.success) {
      return NextResponse.json({ error: "Invalid channel specified" }, { status: 400 });
    }

    const { channel, recipientOverride } = validation.data;
    const result = await PayslipDeliveryService.sendPayslip(id, channel, recipientOverride || undefined);

    if (!result.success) {
      return NextResponse.json({ success: false, error: result.errorMessage || "Failed to send payslip" }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      message: `Payslip sent via ${channel} to ${result.recipient}.`,
      providerMessageId: result.providerMessageId,
    });
  } catch (error: any) {
    console.error("POST /api/payroll/payslips/[id]/send error:", error);
    return NextResponse.json({ error: error.message || "Failed to send payslip" }, { status: 500 });
  }
}
