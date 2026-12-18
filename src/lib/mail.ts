import nodemailer from "nodemailer";

interface SendPasswordResetParams {
  userName: string;
  email: string;
  resetUrl: string;
}

/**
 * Reusable SMTP Transporter instance configured from environment variables.
 * Supports Gmail SMTP (smtp.gmail.com) and standard SMTP providers.
 */
export function getMailTransporter() {
  const host = process.env.SMTP_HOST || "smtp.gmail.com";
  const port = parseInt(process.env.SMTP_PORT || "587", 10);
  const user = process.env.SMTP_USER || "";
  const pass = process.env.SMTP_PASS || "";

  const isSecure = port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure: isSecure,
    auth: {
      user,
      pass,
    },
    tls: {
      rejectUnauthorized: false,
    },
  });
}

/**
 * Sends a professional password reset HTML email to the specified user.
 */
export async function sendPasswordResetEmail({
  userName,
  email,
  resetUrl,
}: SendPasswordResetParams): Promise<{ success: boolean; messageId?: string }> {
  const from = process.env.MAIL_FROM || "BillMaster ERP <support@billmaster.com>";
  const subject = "Reset your BillMaster password";

  const htmlBody = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reset your BillMaster password</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background-color: #f8fafc;
      color: #0f172a;
      margin: 0;
      padding: 0;
      line-height: 1.6;
    }
    .container {
      max-width: 560px;
      margin: 40px auto;
      background-color: #ffffff;
      border-radius: 16px;
      border: 1px solid #e2e8f0;
      overflow: hidden;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05);
    }
    .header {
      background-color: #0f172a;
      padding: 32px 40px;
      text-align: center;
    }
    .logo-text {
      color: #10b981;
      font-size: 24px;
      font-weight: 900;
      letter-spacing: -0.5px;
      margin: 0;
    }
    .subtitle {
      color: #94a3b8;
      font-size: 12px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin-top: 4px;
    }
    .content {
      padding: 40px;
    }
    .greeting {
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
      margin-bottom: 16px;
    }
    .text {
      font-size: 14px;
      color: #475569;
      margin-bottom: 24px;
    }
    .btn-container {
      text-align: center;
      margin: 32px 0;
    }
    .btn {
      display: inline-block;
      background-color: #10b981;
      color: #ffffff !important;
      text-decoration: none;
      font-size: 14px;
      font-weight: 800;
      padding: 14px 32px;
      border-radius: 12px;
      box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
    }
    .notice-box {
      background-color: #f1f5f9;
      border-left: 4px solid #10b981;
      padding: 12px 16px;
      border-radius: 6px;
      font-size: 12px;
      color: #334155;
      margin-bottom: 24px;
    }
    .footer {
      border-top: 1px solid #f1f5f9;
      padding: 24px 40px;
      font-size: 12px;
      color: #94a3b8;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1 class="logo-text">BillMaster ERP</h1>
      <div class="subtitle">Enterprise Multi-Store POS</div>
    </div>
    
    <div class="content">
      <div class="greeting">Hello ${userName},</div>
      
      <p class="text">We received a request to reset your password.</p>
      <p class="text">Click the button below to reset your password.</p>
      
      <div class="btn-container">
        <a href="${resetUrl}" target="_blank" class="btn">Reset Password</a>
      </div>
      
      <div class="notice-box">
        ⏱️ <strong>Note:</strong> The link expires in <strong>15 minutes</strong>.
      </div>
      
      <p class="text">If you did not request this, please ignore this email.</p>
      
      <p class="text" style="margin-top: 32px; font-weight: 600;">
        Regards,<br>
        <strong>BillMaster ERP</strong>
      </p>
    </div>
    
    <div class="footer">
      This is an automated system email sent from BillMaster POS. Please do not reply directly to this message.
    </div>
  </div>
</body>
</html>
  `;

  const textBody = `Hello ${userName},\n\nWe received a request to reset your password.\n\nClick the link below to reset your password:\n${resetUrl}\n\nThe link expires in 15 minutes.\n\nIf you did not request this, please ignore this email.\n\nRegards,\nBillMaster ERP`;

  try {
    const transporter = getMailTransporter();

    const info = await transporter.sendMail({
      from,
      to: email,
      subject,
      text: textBody,
      html: htmlBody,
    });

    console.log(`[SMTP Mail Service] Password reset email sent to ${email} (MessageId: ${info.messageId})`);
    return { success: true, messageId: info.messageId };
  } catch (error: any) {
    console.error(`[SMTP Mail Service Error] Failed to send password reset email to ${email}:`, error?.message || error);
    throw new Error(`Failed to send password reset email via SMTP: ${error?.message || "SMTP connection failed"}`);
  }
}
