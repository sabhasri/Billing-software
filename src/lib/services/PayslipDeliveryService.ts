import { prisma } from "@/lib/prisma";
import crypto from "crypto";
import { WhatsAppService, ServiceDeliveryResult } from "./whatsappService";
import { SMSService } from "./smsService";
import { EmailService } from "./emailService";

export class PayslipDeliveryService {
  /**
   * Cryptographically generate a secure payslip access token.
   * Uses its own secret (distinct from INVOICE_SECRET) so tokens from the two modules
   * are never interchangeable, even though the HMAC construction is identical.
   */
  static generateSecureToken(payslipId: string): string {
    const secret = process.env.PAYSLIP_SECRET || "billmaster_secure_payslip_key_2026";
    return crypto.createHmac("sha256", secret).update(payslipId).digest("hex").substring(0, 16);
  }

  /**
   * Verify secure token for public payslip access
   */
  static verifySecureToken(payslipId: string, token: string): boolean {
    const expected = this.generateSecureToken(payslipId);
    try {
      return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
    } catch {
      return false; // length mismatch etc. -> not a valid token
    }
  }

  /**
   * Send or Resend a Payslip via the specified channel
   */
  static async sendPayslip(
    payslipId: string,
    channel: "WHATSAPP" | "SMS" | "EMAIL",
    recipientOverride?: string
  ): Promise<ServiceDeliveryResult> {
    const payslip = await prisma.payslip.findUnique({
      where: { id: payslipId },
      include: {
        store: true,
        payrollRun: true,
        user: { select: { name: true, employeeCode: true, phone: true, email: true } },
      },
    });

    if (!payslip) {
      return { success: false, errorMessage: "Payslip not found.", recipient: "N/A", channel };
    }

    if (payslip.status === "Draft") {
      return {
        success: false,
        errorMessage: "Cannot send a Draft payslip. Finalize the payroll run first.",
        recipient: "N/A",
        channel,
      };
    }

    const employeeName = payslip.user.name;
    const phone = recipientOverride || payslip.user.phone || "";
    const email = recipientOverride || payslip.user.email || "";
    const recipient = channel === "EMAIL" ? email : phone;

    if (channel === "EMAIL" && (!email || !email.includes("@"))) {
      return { success: false, errorMessage: "Employee email address is missing.", recipient: "N/A", channel: "EMAIL" };
    }
    if ((channel === "WHATSAPP" || channel === "SMS") && !phone) {
      return { success: false, errorMessage: "Employee mobile number is missing.", recipient: "N/A", channel };
    }

    // Generate Secure Payslip URL
    const token = this.generateSecureToken(payslip.id);
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "http://localhost:3000";
    const payslipUrl = `${baseUrl}/payslip/${payslip.id}?token=${token}`;

    // 1. Create PayslipDeliveryLog record in PENDING status
    const deliveryRecord = await prisma.payslipDeliveryLog.create({
      data: {
        storeId: payslip.storeId,
        payslipId: payslip.id,
        channel,
        recipient,
        status: "PENDING",
        payslipUrl,
      },
    });

    let result: ServiceDeliveryResult;

    // 2. Route to appropriate service
    if (channel === "WHATSAPP") {
      result = await WhatsAppService.sendWhatsAppPayslip({
        toPhone: phone,
        employeeName,
        storeName: payslip.store.name,
        month: payslip.payrollRun.month,
        year: payslip.payrollRun.year,
        netSalary: Number(payslip.netSalary),
        payslipUrl,
      });
    } else if (channel === "SMS") {
      result = await SMSService.sendSMSPayslip({
        toPhone: phone,
        employeeName,
        storeName: payslip.store.name,
        month: payslip.payrollRun.month,
        year: payslip.payrollRun.year,
        netSalary: Number(payslip.netSalary),
        payslipUrl,
      });
    } else {
      result = await EmailService.sendEmailPayslip({
        toEmail: email,
        employeeName,
        employeeCode: payslip.user.employeeCode || undefined,
        storeName: payslip.store.name,
        month: payslip.payrollRun.month,
        year: payslip.payrollRun.year,
        grossEarnings: Number(payslip.grossEarnings),
        totalDeductions: Number(payslip.totalDeductions),
        netSalary: Number(payslip.netSalary),
        payslipUrl,
      });
    }

    // 3. Update PayslipDeliveryLog with final status & providerMessageId
    await prisma.payslipDeliveryLog.update({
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
   * Fetch complete delivery history for a payslip
   */
  static async getDeliveryHistory(payslipId: string) {
    return prisma.payslipDeliveryLog.findMany({
      where: { payslipId },
      orderBy: { createdAt: "desc" },
    });
  }
}
