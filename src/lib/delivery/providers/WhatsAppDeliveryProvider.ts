export interface DeliveryResult {
  success: boolean;
  messageId?: string;
  error?: string;
  recipient: string;
  channel: "WhatsApp" | "SMS" | "Email";
  receiptUrl?: string;
}

export interface WhatsAppPayload {
  toPhone: string;
  customerName: string;
  invoiceNumber: string;
  grandTotal: number;
  currencySymbol?: string;
  receiptUrl: string;
  storeName: string;
}

export class WhatsAppDeliveryProvider {
  /**
   * Send WhatsApp Receipt via Twilio API or Sandbox Mode
   */
  static async sendWhatsAppReceipt(
    payload: WhatsAppPayload,
    config: {
      accountSid?: string | null;
      authToken?: string | null;
      whatsappNumber?: string | null;
      sandboxMode?: boolean;
    }
  ): Promise<DeliveryResult> {
    const cleanPhone = payload.toPhone.replace(/\D/g, "");
    if (!cleanPhone) {
      return {
        success: false,
        error: "Invalid phone number for WhatsApp delivery",
        recipient: payload.toPhone,
        channel: "WhatsApp",
      };
    }

    const formattedPhone = cleanPhone.length === 10 ? `+91${cleanPhone}` : `+${cleanPhone}`;
    const whatsappRecipient = `whatsapp:${formattedPhone}`;

    const messageText = `Hello ${payload.customerName || "Customer"}, thank you for shopping at *${payload.storeName}*!

Invoice No: *${payload.invoiceNumber}*
Total Amount: *${payload.currencySymbol || "₹"}${payload.grandTotal.toFixed(2)}*

View your full digital receipt here:
${payload.receiptUrl}

Thank you for your business!`;

    const accountSid = config.accountSid || process.env.TWILIO_ACCOUNT_SID;
    const authToken = config.authToken || process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = config.whatsappNumber || process.env.TWILIO_WHATSAPP_NUMBER || "whatsapp:+14155238886";

    // Sandbox / Mock / Test Mode
    if (config.sandboxMode || !accountSid || !authToken) {
      console.log(`[WhatsApp Provider - Sandbox Mode] Sending receipt to ${whatsappRecipient}:`, messageText);
      return {
        success: true,
        messageId: `WA_MOCK_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        recipient: formattedPhone,
        channel: "WhatsApp",
        receiptUrl: payload.receiptUrl,
      };
    }

    try {
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const authHeader = "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64");

      const bodyData = new URLSearchParams();
      bodyData.append("From", fromNumber.startsWith("whatsapp:") ? fromNumber : `whatsapp:${fromNumber}`);
      bodyData.append("To", whatsappRecipient);
      bodyData.append("Body", messageText);

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: authHeader,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: bodyData.toString(),
      });

      const resJson = await response.json();

      if (!response.ok) {
        return {
          success: false,
          error: resJson.message || `Twilio error ${response.status}`,
          recipient: formattedPhone,
          channel: "WhatsApp",
          receiptUrl: payload.receiptUrl,
        };
      }

      return {
        success: true,
        messageId: resJson.sid || resJson.account_sid,
        recipient: formattedPhone,
        channel: "WhatsApp",
        receiptUrl: payload.receiptUrl,
      };
    } catch (err: any) {
      console.error("[WhatsApp Provider Error]:", err);
      return {
        success: false,
        error: err.message || "Failed to reach Twilio WhatsApp API",
        recipient: formattedPhone,
        channel: "WhatsApp",
        receiptUrl: payload.receiptUrl,
      };
    }
  }
}
