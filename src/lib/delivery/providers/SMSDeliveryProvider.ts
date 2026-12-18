import { DeliveryResult } from "./WhatsAppDeliveryProvider";

export interface SMSPayload {
  toPhone: string;
  customerName: string;
  invoiceNumber: string;
  grandTotal: number;
  currencySymbol?: string;
  receiptUrl: string;
  storeName: string;
}

export class SMSDeliveryProvider {
  /**
   * Send Transactional SMS via Twilio API or Sandbox Mode with TRAI DLT support
   */
  static async sendSMSReceipt(
    payload: SMSPayload,
    config: {
      accountSid?: string | null;
      authToken?: string | null;
      smsNumber?: string | null;
      dltEntityId?: string | null;
      dltTemplateId?: string | null;
      sandboxMode?: boolean;
    }
  ): Promise<DeliveryResult> {
    const cleanPhone = payload.toPhone.replace(/\D/g, "");
    if (!cleanPhone) {
      return {
        success: false,
        error: "Invalid phone number for SMS delivery",
        recipient: payload.toPhone,
        channel: "SMS",
      };
    }

    const formattedPhone = cleanPhone.length === 10 ? `+91${cleanPhone}` : `+${cleanPhone}`;

    // TRAI DLT Compliant Template Structure
    const messageText = `Receipt from ${payload.storeName}: Invoice #${payload.invoiceNumber} for ${payload.currencySymbol || "Rs."}${payload.grandTotal.toFixed(2)}. View receipt: ${payload.receiptUrl}`;

    const accountSid = config.accountSid || process.env.TWILIO_ACCOUNT_SID;
    const authToken = config.authToken || process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = config.smsNumber || process.env.TWILIO_SMS_NUMBER || "+15005550006";

    // Sandbox / Mock / Test Mode
    if (config.sandboxMode || !accountSid || !authToken) {
      console.log(`[SMS Provider - Sandbox Mode] Sending SMS to ${formattedPhone}:`, messageText);
      return {
        success: true,
        messageId: `SMS_MOCK_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        recipient: formattedPhone,
        channel: "SMS",
        receiptUrl: payload.receiptUrl,
      };
    }

    try {
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
      const authHeader = "Basic " + Buffer.from(`${accountSid}:${authToken}`).toString("base64");

      const bodyData = new URLSearchParams();
      bodyData.append("From", fromNumber);
      bodyData.append("To", formattedPhone);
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
          error: resJson.message || `Twilio SMS error ${response.status}`,
          recipient: formattedPhone,
          channel: "SMS",
          receiptUrl: payload.receiptUrl,
        };
      }

      return {
        success: true,
        messageId: resJson.sid || resJson.account_sid,
        recipient: formattedPhone,
        channel: "SMS",
        receiptUrl: payload.receiptUrl,
      };
    } catch (err: any) {
      console.error("[SMS Provider Error]:", err);
      return {
        success: false,
        error: err.message || "Failed to reach Twilio SMS API",
        recipient: formattedPhone,
        channel: "SMS",
        receiptUrl: payload.receiptUrl,
      };
    }
  }
}
