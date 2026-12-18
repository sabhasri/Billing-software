import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * Meta Webhook verification handshake (GET)
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN || "billmaster_whatsapp_verify_token";

  if (mode === "subscribe" && token === verifyToken) {
    console.log("[WhatsApp Webhook] Handshake verified successfully.");
    return new Response(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

/**
 * WhatsApp Business Status Callback (POST)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();

    // Parse Meta WhatsApp status event
    const entry = body?.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const statuses = value?.statuses;

    if (statuses && Array.isArray(statuses)) {
      for (const st of statuses) {
        const messageId = st.id;
        const status = st.status?.toUpperCase(); // SENT, DELIVERED, READ, FAILED

        if (messageId && status) {
          const updateData: any = {};
          if (status === "SENT") {
            updateData.status = "SENT";
            updateData.sentAt = new Date();
          } else if (status === "DELIVERED") {
            updateData.status = "DELIVERED";
            updateData.deliveredAt = new Date();
          } else if (status === "READ") {
            updateData.status = "READ";
            updateData.readAt = new Date();
          } else if (status === "FAILED") {
            updateData.status = "FAILED";
            updateData.failedAt = new Date();
            updateData.errorMessage = st.errors?.[0]?.title || "WhatsApp delivery failed";
          }

          const record = await prisma.invoiceDelivery.findFirst({
            where: { providerMessageId: messageId },
          });

          if (record) {
            await prisma.invoiceDelivery.update({
              where: { id: record.id },
              data: updateData,
            });
            console.log(`[WhatsApp Webhook] Updated delivery status for ${messageId} to ${status}`);
          }
        }
      }
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[WhatsApp Webhook POST Error]:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
