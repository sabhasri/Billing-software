import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/currentUser";
import { generateTwoFactorSetup } from "@/lib/totp";
import { requirePermission } from "@/lib/permissions";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthenticated" }, { status: 401 });
    }

    const setup = generateTwoFactorSetup(user.email);

    return NextResponse.json({
      success: true,
      secret: setup.secret,
      qrCodeUrl: setup.qrCodeUrl,
      backupCodes: setup.backupCodes,
      message: "2FA setup secret generated. Please scan QR code and confirm with a 6-digit code.",
    });
  } catch (error: any) {
    console.error("2FA Setup API Error:", error);
    return NextResponse.json({ error: "Failed to initialize 2FA setup" }, { status: 500 });
  }
}
