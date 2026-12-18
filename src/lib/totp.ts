import crypto from "crypto";

// Base32 Alphabet (RFC 4648)
const BASE32_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_CHARS[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_CHARS[(value << (5 - bits)) & 31];
  }

  return output;
}

function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const val = BASE32_CHARS.indexOf(cleaned[i]);
    if (val === -1) continue;
    value = (value << 5) | val;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

function generateHOTP(secretBuffer: Buffer, counter: number): string {
  const buffer = Buffer.alloc(8);
  // Write counter as 64-bit big-endian integer
  buffer.writeUInt32BE(0, 0);
  buffer.writeUInt32BE(counter, 4);

  const hmac = crypto.createHmac("sha1", secretBuffer).update(buffer).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (code % 1000000).toString().padStart(6, "0");
  return otp;
}

/**
 * Generates a TOTP Secret Key, QR Code Auth URI, and 8 single-use Recovery Backup Codes.
 */
export function generateTwoFactorSetup(userEmail: string): {
  secret: string;
  otpauthUri: string;
  qrCodeUrl: string;
  backupCodes: string[];
} {
  const randomBytes = crypto.randomBytes(20);
  const secret = base32Encode(randomBytes);
  const label = encodeURIComponent(`BillMaster POS:${userEmail}`);
  const issuer = encodeURIComponent("BillMaster Enterprise POS");
  const otpauthUri = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}&digits=6&period=30`;
  const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(otpauthUri)}`;

  // Generate 8 random 8-character alphanumeric backup codes
  const backupCodes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const code = crypto.randomBytes(4).toString("hex").toUpperCase();
    const formatted = `${code.substring(0, 4)}-${code.substring(4)}`;
    backupCodes.push(formatted);
  }

  return {
    secret,
    otpauthUri,
    qrCodeUrl,
    backupCodes,
  };
}

/**
 * Verifies a 6-digit TOTP token against a Base32 secret using RFC 6238 standard algorithm
 * with a 1-step clock drift allowance (±30 seconds).
 */
export function verifyTOTP(token: string, secret: string): boolean {
  if (!token || typeof token !== "string") return false;
  const cleanedToken = token.trim().replace(/\s+/g, "");
  if (cleanedToken.length !== 6 || !/^\d+$/.test(cleanedToken)) return false;

  try {
    const secretBuffer = base32Decode(secret);
    const timeStep = 30;
    const currentCounter = Math.floor(Date.now() / 1000 / timeStep);

    // Test current time step, previous step (-30s), and next step (+30s)
    for (let delta = -1; delta <= 1; delta++) {
      const generated = generateHOTP(secretBuffer, currentCounter + delta);
      if (generated === cleanedToken) {
        return true;
      }
    }
  } catch (err) {
    console.error("TOTP Verification Error:", err);
  }

  return false;
}
