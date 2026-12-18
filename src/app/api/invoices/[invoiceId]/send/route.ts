import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { InvoiceDeliveryService } from "@/lib/services/invoiceDeliveryService";
import { z } from "zod";

const sendSchema = z.object({
  channel: z.enum(["WHATSAPP", "SMS", "EMAIL"]),
  recipient: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ invoiceId: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ success: false, error: "Unauthenticated" }, { status: 401 });
    }

    const { invoiceId } = await params;
    const body = await req.json();
    const validation = sendSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { success: false, error: "Invalid channel specified", details: validation.error.flatten() },
        { status: 400 }
      );
    }

    const { channel, recipient } = validation.data;

    const result = await InvoiceDeliveryService.sendInvoice(invoiceId, channel, recipient);

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.errorMessage || "Failed to send invoice", recipient: result.recipient, channel },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: `Invoice successfully sent via ${channel}`,
      providerMessageId: result.providerMessageId,
      recipient: result.recipient,
      channel,
      invoiceUrl: result.invoiceUrl,
    });
  } catch (error: any) {
    console.error("[POST /api/invoices/[invoiceId]/send error]:", error);
    return NextResponse.json({ success: false, error: error.message || "Failed to deliver invoice" }, { status: 500 });
  }
}
