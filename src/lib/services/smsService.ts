import { ServiceDeliveryResult } from "./whatsappService";

export interface SMSServicePayload {
  toPhone: string;
  customerName?: string;
  storeName: string;
  invoiceNumber: string;
  amount: number;
  invoiceUrl: string;
}

export interface SMSPayslipPayload {
  toPhone: string;
  employeeName?: string;
  storeName: string;
  month: number;
  year: number;
  netSalary: number;
  payslipUrl: string;
}

/**
 * Normalizes phone numbers to MSG91 required format (e.g. 919876543210)
 */
export function normalizeIndianPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";

  // 10 digit Indian number without country code
  if (digits.length === 10) {
    return `91${digits}`;
  }

  // 12 digit Indian number starting with 91
  if (digits.length === 12 && digits.startsWith("91")) {
    return digits;
  }

  // Fallback to raw digits if non-Indian or with country code
  return digits;
}

export class SMSService {
  /**
   * Send Transactional Customer Invoice SMS via MSG91 v5 Flow API
   */
  static async sendSMSInvoice(
    payload: SMSServicePayload,
    config?: {
      authKey?: string | null;
      templateId?: string | null;
      senderId?: string | null;
    }
  ): Promise<ServiceDeliveryResult> {
    const cleanPhone = normalizeIndianPhone(payload.toPhone);
    if (!cleanPhone) {
      return {
        success: false,
        errorMessage: "Customer mobile number is missing or invalid.",
        recipient: payload.toPhone,
        channel: "SMS",
      };
    }

    const formattedPhone = `+${cleanPhone}`;
    const maskedPhone = formattedPhone.length > 5 ? `${formattedPhone.slice(0, 5)}****${formattedPhone.slice(-2)}` : formattedPhone;

    const authKey = config?.authKey || process.env.MSG91_AUTH_KEY;
    const templateId = config?.templateId || process.env.MSG91_SMS_TEMPLATE_ID;
    const senderId = config?.senderId || process.env.MSG91_SMS_SENDER_ID;

    // Verify credentials exist before making external call
    if (!authKey || !templateId || authKey === "YOUR_MSG91_AUTH_KEY" || templateId === "YOUR_MSG91_SMS_TEMPLATE_ID") {
      const missingErr = "MSG91 SMS configuration missing. Please configure MSG91_AUTH_KEY and MSG91_SMS_TEMPLATE_ID in .env file.";
      console.log(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: SMS
Recipient: ${maskedPhone}
Provider: MSG91 SMS Flow API
Status: FAILED
Provider Error: ${missingErr}`);

      return {
        success: false,
        errorMessage: missingErr,
        recipient: formattedPhone,
        channel: "SMS",
        invoiceUrl: payload.invoiceUrl,
      };
    }

    try {
      const endpoint = "https://control.msg91.com/api/v5/flow/";

      const bodyPayload: any = {
        template_id: templateId,
        short_url: "1",
        recipients: [
          {
            mobiles: cleanPhone,
            customerName: payload.customerName || "Customer",
            invoiceNumber: payload.invoiceNumber,
            amount: payload.amount.toFixed(2),
            storeName: payload.storeName,
            invoiceUrl: payload.invoiceUrl,
          },
        ],
      };

      if (senderId) {
        bodyPayload.sender = senderId;
      }

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          authkey: authKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyPayload),
      });

      const resJson = await response.json();

      if (!response.ok || resJson.type === "error") {
        const errorMsg = resJson.message || `MSG91 SMS API error ${response.status}`;
        console.error(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: SMS
Recipient: ${maskedPhone}
Provider: MSG91 SMS Flow API
Status: FAILED
Provider Error: ${errorMsg}`);

        return {
          success: false,
          errorMessage: errorMsg,
          recipient: formattedPhone,
          channel: "SMS",
          invoiceUrl: payload.invoiceUrl,
        };
      }

      const requestId = resJson.request_id || resJson.message_id || `msg91_${Date.now()}`;
      console.log(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: SMS
Recipient: ${maskedPhone}
Provider: MSG91 SMS Flow API
Status: SUCCESS
Message ID: ${requestId}`);

      return {
        success: true,
        providerMessageId: requestId,
        recipient: formattedPhone,
        channel: "SMS",
        invoiceUrl: payload.invoiceUrl,
      };
    } catch (err: any) {
      const errorMsg = err.message || "Unable to send SMS invoice via MSG91 server.";
      console.error(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: SMS
Recipient: ${maskedPhone}
Provider: MSG91 SMS Flow API
Status: FAILED
Provider Error: ${errorMsg}`);

      return {
        success: false,
        errorMessage: errorMsg,
        recipient: formattedPhone,
        channel: "SMS",
        invoiceUrl: payload.invoiceUrl,
      };
    }
  }

  /**
   * Send Employee Payslip SMS via MSG91 v5 Flow API.
   * Uses its own DLT-registered template (MSG91_PAYSLIP_SMS_TEMPLATE_ID), separate from the
   * invoice SMS template, since Indian TRAI/DLT rules tie approved content to a template ID.
   */
  static async sendSMSPayslip(
    payload: SMSPayslipPayload,
    config?: {
      authKey?: string | null;
      templateId?: string | null;
      senderId?: string | null;
    }
  ): Promise<ServiceDeliveryResult> {
    const cleanPhone = normalizeIndianPhone(payload.toPhone);
    if (!cleanPhone) {
      return {
        success: false,
        errorMessage: "Employee mobile number is missing or invalid.",
        recipient: payload.toPhone,
        channel: "SMS",
      };
    }

    const formattedPhone = `+${cleanPhone}`;
    const maskedPhone = formattedPhone.length > 5 ? `${formattedPhone.slice(0, 5)}****${formattedPhone.slice(-2)}` : formattedPhone;

    const authKey = config?.authKey || process.env.MSG91_AUTH_KEY;
    const templateId = config?.templateId || process.env.MSG91_PAYSLIP_SMS_TEMPLATE_ID;
    const senderId = config?.senderId || process.env.MSG91_SMS_SENDER_ID;

    if (!authKey || !templateId || authKey === "YOUR_MSG91_AUTH_KEY") {
      const missingErr = "MSG91 SMS payslip configuration missing. Please configure MSG91_AUTH_KEY and MSG91_PAYSLIP_SMS_TEMPLATE_ID in .env file.";
      console.log(`[PayslipDelivery] Channel: SMS Recipient: ${maskedPhone} Status: FAILED Provider Error: ${missingErr}`);
      return {
        success: false,
        errorMessage: missingErr,
        recipient: formattedPhone,
        channel: "SMS",
        invoiceUrl: payload.payslipUrl,
      };
    }

    try {
      const endpoint = "https://control.msg91.com/api/v5/flow/";

      const bodyPayload: any = {
        template_id: templateId,
        short_url: "1",
        recipients: [
          {
            mobiles: cleanPhone,
            employeeName: payload.employeeName || "Employee",
            period: `${payload.month}/${payload.year}`,
            netSalary: payload.netSalary.toFixed(2),
            storeName: payload.storeName,
            payslipUrl: payload.payslipUrl,
          },
        ],
      };

      if (senderId) bodyPayload.sender = senderId;

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { authkey: authKey, "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });

      const resJson = await response.json();

      if (!response.ok || resJson.type === "error") {
        const errorMsg = resJson.message || `MSG91 SMS API error ${response.status}`;
        console.error(`[PayslipDelivery] Channel: SMS Recipient: ${maskedPhone} Status: FAILED Provider Error: ${errorMsg}`);
        return {
          success: false,
          errorMessage: errorMsg,
          recipient: formattedPhone,
          channel: "SMS",
          invoiceUrl: payload.payslipUrl,
        };
      }

      const requestId = resJson.request_id || resJson.message_id || `msg91_${Date.now()}`;
      console.log(`[PayslipDelivery] Channel: SMS Recipient: ${maskedPhone} Status: SUCCESS Message ID: ${requestId}`);

      return {
        success: true,
        providerMessageId: requestId,
        recipient: formattedPhone,
        channel: "SMS",
        invoiceUrl: payload.payslipUrl,
      };
    } catch (err: any) {
      const errorMsg = err.message || "Unable to send SMS payslip via MSG91 server.";
      console.error(`[PayslipDelivery] Channel: SMS Recipient: ${maskedPhone} Status: FAILED Provider Error: ${errorMsg}`);
      return {
        success: false,
        errorMessage: errorMsg,
        recipient: formattedPhone,
        channel: "SMS",
        invoiceUrl: payload.payslipUrl,
      };
    }
  }
}
