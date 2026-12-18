import { ServiceDeliveryResult } from "./whatsappService";

export interface EmailServicePayload {
  toEmail: string;
  customerName: string;
  storeName: string;
  storeAddress?: string;
  storePhone?: string;
  invoiceNumber: string;
  amount: number;
  date: string;
  invoiceUrl: string;
  items: Array<{
    productName: string;
    quantity: number;
    sellingPrice: number;
    total: number;
  }>;
  subtotal: number;
  discountAmount: number;
  cgst: number;
  sgst: number;
  paymentMode: string;
}

export interface EmailPayslipPayload {
  toEmail: string;
  employeeName: string;
  employeeCode?: string;
  storeName: string;
  month: number;
  year: number;
  grossEarnings: number;
  totalDeductions: number;
  netSalary: number;
  payslipUrl: string;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export class EmailService {
  /**
   * Send Customer Invoice Email via Resend API
   */
  static async sendEmailInvoice(
    payload: EmailServicePayload,
    config?: {
      emailFrom?: string | null;
      apiKey?: string | null;
    }
  ): Promise<ServiceDeliveryResult> {
    // 1. Customer Email Validation
    if (!payload.toEmail || !payload.toEmail.trim()) {
      return {
        success: false,
        errorMessage: "Customer email address is missing. Please update the customer details before sending the invoice.",
        recipient: "N/A",
        channel: "EMAIL",
      };
    }

    const emailTrimmed = payload.toEmail.trim();
    if (!emailTrimmed.includes("@") || !emailTrimmed.includes(".") || emailTrimmed.length < 5) {
      return {
        success: false,
        errorMessage: "Please enter a valid customer email address.",
        recipient: emailTrimmed,
        channel: "EMAIL",
      };
    }

    const maskedEmail = emailTrimmed.replace(/^(.{2})(.*)(@.*)$/, "$1****$3");
    const resendApiKey = config?.apiKey || process.env.RESEND_API_KEY;
    const emailFrom = config?.emailFrom || process.env.EMAIL_FROM || "BillMaster <invoice@m2pnexus.com>";

    // 2. Resend Credential Check
    if (!resendApiKey || resendApiKey === "YOUR_RESEND_API_KEY") {
      const missingErr = "Email configuration missing. Please configure RESEND_API_KEY in .env file.";
      console.log(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: EMAIL
Recipient: ${maskedEmail}
Provider: Resend API
Status: FAILED
Provider Error: ${missingErr}`);

      return {
        success: false,
        errorMessage: missingErr,
        recipient: emailTrimmed,
        channel: "EMAIL",
        invoiceUrl: payload.invoiceUrl,
      };
    }

    const subject = `Your BillMaster Invoice ${payload.invoiceNumber}`;

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
        <div style="background-color: #0f172a; color: #ffffff; padding: 24px; text-align: center;">
          <h2 style="margin:0; font-size:20px; font-weight:bold;">${payload.storeName}</h2>
          <p style="margin:4px 0 0; font-size:12px; color:#94a3b8;">Tax Invoice #${payload.invoiceNumber}</p>
        </div>
        <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
          <p>Dear <strong>${payload.customerName || "Valued Customer"}</strong>,</p>
          <p>Thank you for your purchase.</p>
          <table style="width:100%; border-collapse:collapse; font-size:13px; margin: 16px 0;">
            <tr style="background:#f8fafc;"><td style="padding:10px; border:1px solid #e2e8f0;">Invoice Number</td><td style="padding:10px; border:1px solid #e2e8f0; font-weight:bold; font-family:monospace;">${payload.invoiceNumber}</td></tr>
            <tr><td style="padding:10px; border:1px solid #e2e8f0;">Invoice Amount</td><td style="padding:10px; border:1px solid #e2e8f0; font-weight:bold; color:#059669; font-size:15px;">₹${payload.amount.toFixed(2)}</td></tr>
            <tr style="background:#f8fafc;"><td style="padding:10px; border:1px solid #e2e8f0;">Date</td><td style="padding:10px; border:1px solid #e2e8f0;">${payload.date}</td></tr>
            <tr><td style="padding:10px; border:1px solid #e2e8f0;">Payment Mode</td><td style="padding:10px; border:1px solid #e2e8f0; font-weight:bold;">${payload.paymentMode}</td></tr>
          </table>
          <p>Please find your digital tax invoice PDF link below:</p>
          <div style="text-align:center; margin: 28px 0;">
            <a href="${payload.invoiceUrl}" style="background:#059669; color:#ffffff; padding:14px 28px; border-radius:8px; text-decoration:none; font-weight:bold; font-size:14px; display:inline-block;">View & Download PDF Invoice</a>
          </div>
          <p style="font-size:13px; color:#475569;">Thank you for choosing us.</p>
          <p style="font-size:13px; font-weight:bold; color:#0f172a; margin-top:20px;">Regards,<br>BillMaster</p>
        </div>
      </div>
    `;

    const textContent = `Dear ${payload.customerName || "Valued Customer"},\n\nThank you for your purchase.\n\nInvoice Number: ${payload.invoiceNumber}\nInvoice Amount: ₹${payload.amount.toFixed(2)}\nDate: ${payload.date}\nPayment Mode: ${payload.paymentMode}\n\nView and download your digital tax invoice:\n${payload.invoiceUrl}\n\nThank you for choosing us.\n\nRegards,\nBillMaster`;

    try {
      const endpoint = "https://api.resend.com/emails";

      const resendPayload = {
        from: emailFrom,
        to: [emailTrimmed],
        subject,
        html: htmlContent,
        text: textContent,
      };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(resendPayload),
      });

      const resJson = await response.json();

      if (!response.ok) {
        const rawErr = resJson.message || resJson.error?.message || `Resend API error ${response.status}`;
        
        let formattedErr = rawErr;
        if (rawErr.toLowerCase().includes("domain") || rawErr.toLowerCase().includes("verify") || rawErr.toLowerCase().includes("validation_error") || response.status === 403) {
          formattedErr = "m2pnexus.com domain verification is required in Resend. Please verify domain DNS records in Resend panel.";
        }

        console.error(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: EMAIL
Recipient: ${maskedEmail}
Provider: Resend API
Status: FAILED
Provider Error: ${formattedErr}`);

        return {
          success: false,
          errorMessage: formattedErr,
          recipient: emailTrimmed,
          channel: "EMAIL",
          invoiceUrl: payload.invoiceUrl,
        };
      }

      const resendId = resJson.id || `resend_${Date.now()}`;
      console.log(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: EMAIL
Recipient: ${maskedEmail}
Provider: Resend API
Status: SUCCESS
Message ID: ${resendId}`);

      return {
        success: true,
        providerMessageId: resendId,
        recipient: emailTrimmed,
        channel: "EMAIL",
        invoiceUrl: payload.invoiceUrl,
      };
    } catch (err: any) {
      const errorMsg = err.message || "Failed to send invoice email via Resend.";
      console.error(`[InvoiceDelivery]
Invoice: ${payload.invoiceNumber}
Channel: EMAIL
Recipient: ${maskedEmail}
Provider: Resend API
Status: FAILED
Provider Error: ${errorMsg}`);

      return {
        success: false,
        errorMessage: errorMsg,
        recipient: emailTrimmed,
        channel: "EMAIL",
        invoiceUrl: payload.invoiceUrl,
      };
    }
  }

  /**
   * Send Employee Payslip Email via Resend API. Unlike WhatsApp/SMS, Resend has no
   * pre-approved-template restriction, so this builds its own HTML directly.
   */
  static async sendEmailPayslip(
    payload: EmailPayslipPayload,
    config?: { emailFrom?: string | null; apiKey?: string | null }
  ): Promise<ServiceDeliveryResult> {
    if (!payload.toEmail || !payload.toEmail.trim()) {
      return {
        success: false,
        errorMessage: "Employee email address is missing. Please update the employee profile before sending the payslip.",
        recipient: "N/A",
        channel: "EMAIL",
      };
    }

    const emailTrimmed = payload.toEmail.trim();
    if (!emailTrimmed.includes("@") || !emailTrimmed.includes(".") || emailTrimmed.length < 5) {
      return {
        success: false,
        errorMessage: "Please enter a valid employee email address.",
        recipient: emailTrimmed,
        channel: "EMAIL",
      };
    }

    const maskedEmail = emailTrimmed.replace(/^(.{2})(.*)(@.*)$/, "$1****$3");
    const resendApiKey = config?.apiKey || process.env.RESEND_API_KEY;
    const emailFrom = config?.emailFrom || process.env.EMAIL_FROM || "BillMaster <invoice@m2pnexus.com>";

    if (!resendApiKey || resendApiKey === "YOUR_RESEND_API_KEY") {
      const missingErr = "Email configuration missing. Please configure RESEND_API_KEY in .env file.";
      console.log(`[PayslipDelivery] Channel: EMAIL Recipient: ${maskedEmail} Status: FAILED Provider Error: ${missingErr}`);
      return {
        success: false,
        errorMessage: missingErr,
        recipient: emailTrimmed,
        channel: "EMAIL",
        invoiceUrl: payload.payslipUrl,
      };
    }

    const periodLabel = `${MONTH_NAMES[payload.month - 1] || payload.month} ${payload.year}`;
    const subject = `Your Payslip for ${periodLabel} - ${payload.storeName}`;

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
        <div style="background-color: #0f172a; color: #ffffff; padding: 24px; text-align: center;">
          <h2 style="margin:0; font-size:20px; font-weight:bold;">${payload.storeName}</h2>
          <p style="margin:4px 0 0; font-size:12px; color:#94a3b8;">Payslip for ${periodLabel}</p>
        </div>
        <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.6;">
          <p>Dear <strong>${payload.employeeName}</strong>${payload.employeeCode ? ` (${payload.employeeCode})` : ""},</p>
          <p>Your payslip for <strong>${periodLabel}</strong> has been processed.</p>
          <table style="width:100%; border-collapse:collapse; font-size:13px; margin: 16px 0;">
            <tr style="background:#f8fafc;"><td style="padding:10px; border:1px solid #e2e8f0;">Gross Earnings</td><td style="padding:10px; border:1px solid #e2e8f0; font-weight:bold;">₹${payload.grossEarnings.toFixed(2)}</td></tr>
            <tr><td style="padding:10px; border:1px solid #e2e8f0;">Total Deductions</td><td style="padding:10px; border:1px solid #e2e8f0; font-weight:bold; color:#dc2626;">-₹${payload.totalDeductions.toFixed(2)}</td></tr>
            <tr style="background:#f8fafc;"><td style="padding:10px; border:1px solid #e2e8f0;">Net Salary</td><td style="padding:10px; border:1px solid #e2e8f0; font-weight:bold; color:#059669; font-size:15px;">₹${payload.netSalary.toFixed(2)}</td></tr>
          </table>
          <p>Please find your detailed digital payslip below:</p>
          <div style="text-align:center; margin: 28px 0;">
            <a href="${payload.payslipUrl}" style="background:#059669; color:#ffffff; padding:14px 28px; border-radius:8px; text-decoration:none; font-weight:bold; font-size:14px; display:inline-block;">View & Download Payslip</a>
          </div>
          <p style="font-size:11px; color:#94a3b8;">This is a confidential document intended only for the named recipient.</p>
          <p style="font-size:13px; font-weight:bold; color:#0f172a; margin-top:20px;">Regards,<br>${payload.storeName}</p>
        </div>
      </div>
    `;

    const textContent = `Dear ${payload.employeeName},\n\nYour payslip for ${periodLabel} has been processed.\n\nGross Earnings: ₹${payload.grossEarnings.toFixed(2)}\nTotal Deductions: -₹${payload.totalDeductions.toFixed(2)}\nNet Salary: ₹${payload.netSalary.toFixed(2)}\n\nView your digital payslip:\n${payload.payslipUrl}\n\nRegards,\n${payload.storeName}`;

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: emailFrom, to: [emailTrimmed], subject, html: htmlContent, text: textContent }),
      });

      const resJson = await response.json();

      if (!response.ok) {
        const rawErr = resJson.message || resJson.error?.message || `Resend API error ${response.status}`;
        let formattedErr = rawErr;
        if (rawErr.toLowerCase().includes("domain") || rawErr.toLowerCase().includes("verify") || rawErr.toLowerCase().includes("validation_error") || response.status === 403) {
          formattedErr = "Sender domain verification is required in Resend. Please verify domain DNS records in Resend panel.";
        }
        console.error(`[PayslipDelivery] Channel: EMAIL Recipient: ${maskedEmail} Status: FAILED Provider Error: ${formattedErr}`);
        return {
          success: false,
          errorMessage: formattedErr,
          recipient: emailTrimmed,
          channel: "EMAIL",
          invoiceUrl: payload.payslipUrl,
        };
      }

      const resendId = resJson.id || `resend_${Date.now()}`;
      console.log(`[PayslipDelivery] Channel: EMAIL Recipient: ${maskedEmail} Status: SUCCESS Message ID: ${resendId}`);

      return {
        success: true,
        providerMessageId: resendId,
        recipient: emailTrimmed,
        channel: "EMAIL",
        invoiceUrl: payload.payslipUrl,
      };
    } catch (err: any) {
      const errorMsg = err.message || "Failed to send payslip email via Resend.";
      console.error(`[PayslipDelivery] Channel: EMAIL Recipient: ${maskedEmail} Status: FAILED Provider Error: ${errorMsg}`);
      return {
        success: false,
        errorMessage: errorMsg,
        recipient: emailTrimmed,
        channel: "EMAIL",
        invoiceUrl: payload.payslipUrl,
      };
    }
  }
}
