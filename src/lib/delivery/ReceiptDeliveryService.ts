import { prisma } from "@/lib/prisma";
import { WhatsAppDeliveryProvider, DeliveryResult } from "./providers/WhatsAppDeliveryProvider";
import { EmailDeliveryProvider } from "./providers/EmailDeliveryProvider";
import { SMSService } from "@/lib/services/smsService";

export class ReceiptDeliveryService {
  /**
   * Main Entry Point: Asynchronously deliver receipt right after invoice creation.
   * Runs in non-blocking background mode so POS checkout response is never delayed.
   */
  static triggerAsyncDelivery(saleId: string): void {
    // Execute asynchronously in background
    setImmediate(async () => {
      try {
        await this.processReceiptDelivery(saleId);
      } catch (err) {
        console.error(`[ReceiptDeliveryService Background Error] Sale ID ${saleId}:`, err);
      }
    });
  }

  /**
   * Process receipt delivery with channel priority, fallbacks, idempotency, and DB logging
   */
  static async processReceiptDelivery(saleId: string): Promise<DeliveryResult[]> {
    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      include: {
        store: true,
        customer: true,
        items: {
          include: { product: { select: { name: true } } },
        },
      },
    });

    if (!sale) {
      console.warn(`[ReceiptDeliveryService] Sale not found: ${saleId}`);
      return [];
    }

    // Idempotency Check: Prevent duplicate sends if already successfully delivered
    const existingLog = await prisma.receiptDeliveryLog.findFirst({
      where: { saleId, status: { in: ["Sent", "Delivered"] } },
    });

    if (existingLog) {
      console.log(`[ReceiptDeliveryService Idempotency] Receipt for sale ${sale.invoiceNumber} already delivered.`);
      return [
        {
          success: true,
          messageId: existingLog.messageId || "ALREADY_SENT",
          recipient: existingLog.recipient,
          channel: existingLog.channel as any,
          receiptUrl: existingLog.receiptUrl || undefined,
        },
      ];
    }

    // Fetch Store Settings or defaults
    const settings = (await prisma.receiptDeliverySetting.findUnique({
      where: { storeId: sale.storeId },
    })) || {
      // SMS-only for now, per explicit request — WhatsApp/Email left wired but switched off
      // at this default. Flip these back on (and restore fallbackPriority) once that's wanted;
      // if a ReceiptDeliverySetting row already exists for a store, update it there instead,
      // since a DB row overrides this in-code default entirely.
      whatsappEnabled: false,
      smsEnabled: true,
      emailEnabled: false,
      fallbackPriority: "SMS",
      autoSendOnCheckout: true,
      twilioAccountSid: process.env.TWILIO_ACCOUNT_SID || null,
      twilioAuthToken: process.env.TWILIO_AUTH_TOKEN || null,
      twilioWhatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER || null,
      twilioSmsNumber: process.env.TWILIO_SMS_NUMBER || null,
      smtpHost: process.env.SMTP_HOST || null,
      smtpPort: process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : null,
      smtpUser: process.env.SMTP_USER || null,
      smtpPass: process.env.SMTP_PASS || null,
      smtpFrom: process.env.SMTP_FROM || null,
      dltEntityId: null,
      dltTemplateId: null,
      sandboxMode: process.env.NODE_ENV !== "production",
    };

    if (!settings.autoSendOnCheckout) {
      console.log(`[ReceiptDeliveryService] Auto-send disabled for store ${sale.store.name}`);
      return [];
    }

    // Public Online Receipt View URL
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000";
    const receiptUrl = `${baseUrl}/receipts/${sale.id}`;

    const customerName = sale.customer?.name || sale.customerNameFallback || "Valued Customer";
    const phone = sale.customer?.phone || sale.customerPhoneFallback || "";
    const email = sale.customer?.email || sale.customerEmailFallback || "";

    const customerOptIns = {
      whatsapp: sale.customer ? sale.customer.whatsappOptIn && sale.customer.receiptOptIn : true,
      sms: sale.customer ? sale.customer.smsOptIn && sale.customer.receiptOptIn : true,
      email: sale.customer ? sale.customer.emailOptIn && sale.customer.receiptOptIn : true,
    };

    const priorityChannels = settings.fallbackPriority
      .split(",")
      .map((c) => c.trim() as "WhatsApp" | "SMS" | "Email")
      .filter(Boolean);

    const deliveryResults: DeliveryResult[] = [];
    let deliverySuccessful = false;

    // Iterate through configured fallback channels
    for (const channel of priorityChannels) {
      if (deliverySuccessful && channel !== "Email") {
        // If WhatsApp/SMS already succeeded, continue to Email if recipient email is present
        if (!email || !settings.emailEnabled || !customerOptIns.email) continue;
      }

      if (channel === "WhatsApp" && settings.whatsappEnabled && phone && customerOptIns.whatsapp) {
        console.log(`[ReceiptDeliveryService] Attempting WhatsApp delivery to ${phone}...`);
        const res = await WhatsAppDeliveryProvider.sendWhatsAppReceipt(
          {
            toPhone: phone,
            customerName,
            invoiceNumber: sale.invoiceNumber,
            grandTotal: Number(sale.total),
            receiptUrl,
            storeName: sale.store.name,
          },
          settings
        );

        await this.logDeliveryAttempt(sale, phone, "WhatsApp", res, receiptUrl);
        deliveryResults.push(res);
        if (res.success) {
          deliverySuccessful = true;
        }
      } else if (channel === "SMS" && settings.smsEnabled && phone && customerOptIns.sms) {
        if (deliverySuccessful) continue; // Skip SMS if WhatsApp already succeeded

        console.log(`[ReceiptDeliveryService] Attempting SMS delivery to ${phone} via MSG91...`);
        const smsResult = await SMSService.sendSMSInvoice({
          toPhone: phone,
          customerName,
          storeName: sale.store.name,
          invoiceNumber: sale.invoiceNumber,
          amount: Number(sale.total),
          invoiceUrl: receiptUrl,
        });
        const res: DeliveryResult = {
          success: smsResult.success,
          messageId: smsResult.providerMessageId,
          error: smsResult.errorMessage,
          recipient: smsResult.recipient,
          channel: "SMS",
          receiptUrl,
        };

        await this.logDeliveryAttempt(sale, phone, "SMS", res, receiptUrl);
        deliveryResults.push(res);
        if (res.success) {
          deliverySuccessful = true;
        }
      } else if (channel === "Email" && settings.emailEnabled && email && customerOptIns.email) {
        console.log(`[ReceiptDeliveryService] Attempting Email delivery to ${email}...`);
        const res = await EmailDeliveryProvider.sendEmailReceipt(
          {
            toEmail: email,
            customerName,
            invoiceNumber: sale.invoiceNumber,
            date: sale.createdAt.toISOString(),
            storeName: sale.store.name,
            storeAddress: sale.store.address,
            storePhone: sale.store.phone,
            items: sale.items.map((i) => ({
              productName: i.product.name,
              quantity: i.quantity,
              sellingPrice: Number(i.sellingPrice),
              total: Number(i.total),
            })),
            subtotal: Number(sale.subtotal),
            discountAmount: Number(sale.discountAmount),
            cgst: Number(sale.cgst),
            sgst: Number(sale.sgst),
            roundOff: Number((sale as any).roundOff ?? 0),
            grandTotal: Number(sale.total),
            paymentMode: sale.paymentMode,
            receiptUrl,
          },
          settings
        );

        await this.logDeliveryAttempt(sale, email, "Email", res, receiptUrl);
        deliveryResults.push(res);
      }
    }

    return deliveryResults;
  }

  /**
   * Log delivery attempt to PostgreSQL `receipt_delivery_logs`
   */
  private static async logDeliveryAttempt(
    sale: any,
    recipient: string,
    channel: string,
    result: DeliveryResult,
    receiptUrl: string
  ) {
    try {
      await prisma.receiptDeliveryLog.create({
        data: {
          storeId: sale.storeId,
          saleId: sale.id,
          customerId: sale.customerId || null,
          recipient,
          channel,
          status: result.success ? "Sent" : "Failed",
          attempt: 1,
          messageId: result.messageId || null,
          errorDetails: result.error || null,
          receiptUrl,
        },
      });
    } catch (err) {
      console.error("[ReceiptDeliveryService DB Log Error]:", err);
    }
  }
}
