import { normalizeIndianPhone } from "./smsService";

export interface ServiceDeliveryResult {
  success: boolean;
  providerMessageId?: string;
  errorMessage?: string;
  recipient: string;
  channel: "WHATSAPP" | "SMS" | "EMAIL";
  invoiceUrl?: string;
}

export interface WhatsAppServicePayload {
  toPhone: string;
  customerName: string;
  storeName: string;
  invoiceNumber: string;
  amount: number;
  date: string;
  invoiceUrl: string;
}

export interface WhatsAppPayslipPayload {
  toPhone: string;
  employeeName: string;
  storeName: string;
  month: number;
  year: number;
  netSalary: number;
  payslipUrl: string;
}

export class WhatsAppService {
  /**
   * Send Customer Invoice WhatsApp Message via MSG91 Outbound WhatsApp API
   */
  static async sendWhatsAppInvoice(
    payload: WhatsAppServicePayload,
    config?: {
      authKey?: string | null;
      integratedNumber?: string | null;
      templateId?: string | null;
    }
  ): Promise<ServiceDeliveryResult> {
    const cleanPhone = normalizeIndianPhone(payload.toPhone);
    if (!cleanPhone) {
      return {
        success: false,
        errorMessage: "Customer mobile number is missing or invalid.",
        recipient: payload.toPhone,
        channel: "WHATSAPP",
      };
    }

    const formattedPhone = `+${cleanPhone}`;
    const maskedPhone = formattedPhone.length > 5 ? `${formattedPhone.slice(0, 5)}****${formattedPhone.slice(-2)}` : formattedPhone;

    const authKey = config?.authKey || process.env.MSG91_AUTH_KEY;
    const integratedNumber = config?.integratedNumber || process.env.MSG91_WHATSAPP_INTEGRATED_NUMBER;
    const templateId = config?.templateId || process.env.MSG91_WHATSAPP_TEMPLATE_ID;

    // Verify MSG91 WhatsApp credentials exist before making external API call
    if (!authKey || !integratedNumber || !templateId || authKey === "YOUR_MSG91_AUTH_KEY" || templateId === "YOUR_MSG91_WHATSAPP_TEMPLATE_ID") {
      const missingErr = "MSG91 WhatsApp configuration missing. Please configure MSG91_AUTH_KEY, MSG91_WHATSAPP_INTEGRATED_NUMBER, and MSG91_WHATSAPP_TEMPLATE_ID in .env file.";
      console.log(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: WHATSAPP
Recipient: ${maskedPhone}
Provider: MSG91 WhatsApp Outbound API
Status: FAILED
Provider Error: ${missingErr}`);

      return {
        success: false,
        errorMessage: missingErr,
        recipient: formattedPhone,
        channel: "WHATSAPP",
        invoiceUrl: payload.invoiceUrl,
      };
    }

    try {
      const endpoint = "https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/";

      const bodyPayload = {
        integrated_number: integratedNumber,
        content_type: "template",
        payload: {
          to: cleanPhone,
          type: "template",
          template: {
            name: templateId,
            language: {
              code: "en",
              policy: "deterministic",
            },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: payload.customerName || "Customer" },
                  { type: "text", text: payload.invoiceNumber },
                  { type: "text", text: payload.amount.toFixed(2) },
                  { type: "text", text: payload.storeName },
                  { type: "text", text: payload.invoiceUrl },
                ],
              },
            ],
          },
        },
      };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          authkey: authKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(bodyPayload),
      });

      const resJson = await response.json();

      if (!response.ok || resJson.status === "error" || resJson.type === "error") {
        const errorMsg = resJson.message || resJson.reason || `MSG91 WhatsApp API error ${response.status}`;
        console.error(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: WHATSAPP
Recipient: ${maskedPhone}
Provider: MSG91 WhatsApp Outbound API
Status: FAILED
Provider Error: ${errorMsg}`);

        return {
          success: false,
          errorMessage: errorMsg,
          recipient: formattedPhone,
          channel: "WHATSAPP",
          invoiceUrl: payload.invoiceUrl,
        };
      }

      const providerMessageId = resJson.message_id || resJson.request_id || `msg91_wa_${Date.now()}`;
      console.log(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: WHATSAPP
Recipient: ${maskedPhone}
Provider: MSG91 WhatsApp Outbound API
Status: SUCCESS
Message ID: ${providerMessageId}`);

      return {
        success: true,
        providerMessageId,
        recipient: formattedPhone,
        channel: "WHATSAPP",
        invoiceUrl: payload.invoiceUrl,
      };
    } catch (err: any) {
      const errorMsg = err.message || "Unable to send WhatsApp invoice via MSG91 server.";
      console.error(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: WHATSAPP
Recipient: ${maskedPhone}
Provider: MSG91 WhatsApp Outbound API
Status: FAILED
Provider Error: ${errorMsg}`);

      return {
        success: false,
        errorMessage: errorMsg,
        recipient: formattedPhone,
        channel: "WHATSAPP",
        invoiceUrl: payload.invoiceUrl,
      };
    }
  }

  /**
   * Send Employee Payslip WhatsApp Message via MSG91 Outbound WhatsApp API.
   * Uses its own pre-approved template (MSG91_PAYSLIP_WHATSAPP_TEMPLATE_ID) since WhatsApp
   * Business templates are content-locked and cannot be repurposed from the invoice template.
   */
  static async sendWhatsAppPayslip(
    payload: WhatsAppPayslipPayload,
    config?: {
      authKey?: string | null;
      integratedNumber?: string | null;
      templateId?: string | null;
    }
  ): Promise<ServiceDeliveryResult> {
    const cleanPhone = normalizeIndianPhone(payload.toPhone);
    if (!cleanPhone) {
      return {
        success: false,
        errorMessage: "Employee mobile number is missing or invalid.",
        recipient: payload.toPhone,
        channel: "WHATSAPP",
      };
    }

    const formattedPhone = `+${cleanPhone}`;
    const maskedPhone = formattedPhone.length > 5 ? `${formattedPhone.slice(0, 5)}****${formattedPhone.slice(-2)}` : formattedPhone;

    const authKey = config?.authKey || process.env.MSG91_AUTH_KEY;
    const integratedNumber = config?.integratedNumber || process.env.MSG91_WHATSAPP_INTEGRATED_NUMBER;
    const templateId = config?.templateId || process.env.MSG91_PAYSLIP_WHATSAPP_TEMPLATE_ID;

    if (!authKey || !integratedNumber || !templateId || authKey === "YOUR_MSG91_AUTH_KEY") {
      const missingErr = "MSG91 WhatsApp payslip configuration missing. Please configure MSG91_AUTH_KEY, MSG91_WHATSAPP_INTEGRATED_NUMBER, and MSG91_PAYSLIP_WHATSAPP_TEMPLATE_ID in .env file.";
      console.log(`[PayslipDelivery]
Period: ${payload.month}/${payload.year}
Channel: WHATSAPP
Recipient: ${maskedPhone}
Provider: MSG91 WhatsApp Outbound API
Status: FAILED
Provider Error: ${missingErr}`);

      return {
        success: false,
        errorMessage: missingErr,
        recipient: formattedPhone,
        channel: "WHATSAPP",
        invoiceUrl: payload.payslipUrl,
      };
    }

    try {
      const endpoint = "https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/";

      const bodyPayload = {
        integrated_number: integratedNumber,
        content_type: "template",
        payload: {
          to: cleanPhone,
          type: "template",
          template: {
            name: templateId,
            language: { code: "en", policy: "deterministic" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: payload.employeeName || "Employee" },
                  { type: "text", text: `${payload.month}/${payload.year}` },
                  { type: "text", text: payload.netSalary.toFixed(2) },
                  { type: "text", text: payload.storeName },
                  { type: "text", text: payload.payslipUrl },
                ],
              },
            ],
          },
        },
      };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { authkey: authKey, "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });

      const resJson = await response.json();

      if (!response.ok || resJson.status === "error" || resJson.type === "error") {
        const errorMsg = resJson.message || resJson.reason || `MSG91 WhatsApp API error ${response.status}`;
        console.error(`[PayslipDelivery] Channel: WHATSAPP Recipient: ${maskedPhone} Status: FAILED Provider Error: ${errorMsg}`);
        return {
          success: false,
          errorMessage: errorMsg,
          recipient: formattedPhone,
          channel: "WHATSAPP",
          invoiceUrl: payload.payslipUrl,
        };
      }

      const providerMessageId = resJson.message_id || resJson.request_id || `msg91_wa_${Date.now()}`;
      console.log(`[PayslipDelivery] Channel: WHATSAPP Recipient: ${maskedPhone} Status: SUCCESS Message ID: ${providerMessageId}`);

      return {
        success: true,
        providerMessageId,
        recipient: formattedPhone,
        channel: "WHATSAPP",
        invoiceUrl: payload.payslipUrl,
      };
    } catch (err: any) {
      const errorMsg = err.message || "Unable to send WhatsApp payslip via MSG91 server.";
      console.error(`[PayslipDelivery] Channel: WHATSAPP Recipient: ${maskedPhone} Status: FAILED Provider Error: ${errorMsg}`);
      return {
        success: false,
        errorMessage: errorMsg,
        recipient: formattedPhone,
        channel: "WHATSAPP",
        invoiceUrl: payload.payslipUrl,
      };
    }
  }
}
