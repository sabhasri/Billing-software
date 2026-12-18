import { prisma } from "@/lib/prisma";
import crypto from "crypto";
import { WhatsAppService, ServiceDeliveryResult } from "./whatsappService";
import { SMSService } from "./smsService";
import { EmailService } from "./emailService";

export class InvoiceDeliveryService {
  /**
   * Cryptographically generate a secure invoice access token
   */
  static generateSecureToken(invoiceId: string): string {
    const secret = process.env.INVOICE_SECRET || "billmaster_secure_invoice_key_2026";
    return crypto
      .createHmac("sha256", secret)
      .update(invoiceId)
      .digest("hex")
      .substring(0, 16);
  }

  /**
   * Verify secure token for public invoice access
   */
  static verifySecureToken(invoiceId: string, token: string): boolean {
    const expected = this.generateSecureToken(invoiceId);
    try {
      return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
    } catch {
      return false; // wrong length, so not a valid token
    }
  }

  /**
   * Send or Resend Invoice via specified channel
   */
  static async sendInvoice(
    invoiceId: string,
    channel: "WHATSAPP" | "SMS" | "EMAIL",
    recipientOverride?: string
  ): Promise<ServiceDeliveryResult> {
    const sale = await prisma.sale.findUnique({
      where: { id: invoiceId },
      include: {
        store: true,
        customer: true,
        items: {
          include: { product: { select: { name: true } } },
        },
      },
    });

    if (!sale) {
      return {
        success: false,
        errorMessage: "Invoice not found.",
        recipient: "N/A",
        channel,
      };
    }

    const customerName = sale.customer?.name || sale.customerNameFallback || "Valued Customer";
    const phone = recipientOverride || sale.customer?.phone || sale.customerPhoneFallback || "";
    const email = recipientOverride || sale.customer?.email || sale.customerEmailFallback || "";

    // Generate Secure Invoice URL
    const token = this.generateSecureToken(sale.id);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000";
    const invoiceUrl = `${baseUrl}/invoice/${sale.invoiceNumber}?token=${token}`;

    const recipient = channel === "EMAIL" ? email : phone;

    // Validate recipient existence
    if (channel === "EMAIL" && (!email || !email.includes("@"))) {
      return {
        success: false,
        errorMessage: "Customer email address is missing.",
        recipient: "N/A",
        channel: "EMAIL",
      };
    }

    if ((channel === "WHATSAPP" || channel === "SMS") && !phone) {
      return {
        success: false,
        errorMessage: "Customer mobile number is missing.",
        recipient: "N/A",
        channel,
      };
    }

    // 1. Create InvoiceDelivery record in PENDING status
    const deliveryRecord = await prisma.invoiceDelivery.create({
      data: {
        storeId: sale.storeId,
        invoiceId: sale.id,
        customerId: sale.customerId || null,
        channel,
        recipient,
        status: "PENDING",
        invoiceUrl,
      },
    });

    let result: ServiceDeliveryResult;

    // 2. Route to appropriate service
    if (channel === "WHATSAPP") {
      result = await WhatsAppService.sendWhatsAppInvoice({
        toPhone: phone,
        customerName,
        storeName: sale.store.name,
        invoiceNumber: sale.invoiceNumber,
        amount: Number(sale.total),
        date: new Date(sale.createdAt).toLocaleDateString("en-IN"),
        invoiceUrl,
      });
    } else if (channel === "SMS") {
      result = await SMSService.sendSMSInvoice({
        toPhone: phone,
        storeName: sale.store.name,
        invoiceNumber: sale.invoiceNumber,
        amount: Number(sale.total),
        invoiceUrl,
      });
    } else {
      result = await EmailService.sendEmailInvoice({
        toEmail: email,
        customerName,
        storeName: sale.store.name,
        storeAddress: sale.store.address || undefined,
        storePhone: sale.store.phone || undefined,
        invoiceNumber: sale.invoiceNumber,
        amount: Number(sale.total),
        date: new Date(sale.createdAt).toLocaleDateString("en-IN"),
        invoiceUrl,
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
        paymentMode: sale.paymentMode,
      });
    }

    // 3. Update InvoiceDelivery record with final status & providerMessageId
    await prisma.invoiceDelivery.update({
      where: { id: deliveryRecord.id },
      data: {
        status: result.success ? "SENT" : "FAILED",
        providerMessageId: result.providerMessageId || null,
        sentAt: result.success ? new Date() : null,
        failedAt: !result.success ? new Date() : null,
        errorMessage: result.errorMessage || null,
      },
    });

    return result;
  }

  /**
   * Fetch complete delivery history for an invoice
   */
  static async getDeliveryHistory(invoiceId: string) {
    return await prisma.invoiceDelivery.findMany({
      where: { invoiceId },
      orderBy: { createdAt: "desc" },
    });
  }
}
