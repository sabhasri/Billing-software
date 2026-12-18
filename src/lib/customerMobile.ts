// One reading of an Indian mobile number for billing, so "+91 98765 43210" and "9876543210"
// are treated as the same customer. Safe to use in the browser and on the server.

export type MobileStatus = "empty" | "incomplete" | "valid" | "invalid";

export function readMobile(input: string | null | undefined): { status: MobileStatus; digits: string } {
  const raw = (input || "").trim();
  if (!raw) return { status: "empty", digits: "" };
  if (/[^\d\s+\-()]/.test(raw)) return { status: "invalid", digits: "" };

  let digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    // Only the Indian country code is accepted.
    if (digits.length < 2) return { status: "incomplete", digits: "" };
    if (!digits.startsWith("91")) return { status: "invalid", digits };
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length <= 11) {
    digits = digits.slice(1);
  }

  if (digits.length < 10) return { status: "incomplete", digits };
  if (digits.length === 10 && /^[6-9]/.test(digits)) return { status: "valid", digits };
  return { status: "invalid", digits };
}
