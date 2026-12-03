// Same regex as PATCH /me in ROUTES.md.
export const UPI_VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export function isValidVpa(v: string): boolean {
  return UPI_VPA_RE.test(v.trim());
}

// Dial codes we serve (dual-country, infra/regional-support.md §9). Phone is entered
// at signup before any society, so the user picks the dial code; we store E.164.
export const DIAL_CODES = [
  { code: "+91", label: "🇮🇳 +91", national: /^[6-9]\d{9}$/ },
  { code: "+1", label: "🇺🇸 +1", national: /^\d{10}$/ },
] as const;
export type DialCode = (typeof DIAL_CODES)[number]["code"];

/** Are `national` digits (no dial code) valid for the chosen dial code? */
export function isValidNationalPhone(dial: string, national: string): boolean {
  const re = DIAL_CODES.find((d) => d.code === dial)?.national ?? DIAL_CODES[0].national;
  return re.test(national.replace(/[\s-]/g, ""));
}

/**
 * National digits + dial code → E.164 ("+91XXXXXXXXXX" / "+1XXXXXXXXXX"), or null if
 * invalid. Default dial "+91" keeps existing India-only callers working unchanged.
 */
export function normalisePhone(v: string, dial: DialCode = "+91"): string | null {
  const digits = v.replace(/[\s-]/g, "").replace(/^(\+91|0091|\+1|0)/, "");
  return isValidNationalPhone(dial, digits) ? `${dial}${digits}` : null;
}

/** Split a stored E.164 phone back into [dial code, national digits] for editing. */
export function splitPhone(phone: string): { dial: DialCode; national: string } {
  const p = phone.trim();
  if (p.startsWith("+1")) return { dial: "+1", national: p.slice(2) };
  if (p.startsWith("+91")) return { dial: "+91", national: p.slice(3) };
  return { dial: "+91", national: p.replace(/^\+/, "") };
}

export function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

/** UTR / UPI reference: 12 digits is standard; allow 10-22 alphanumerics. */
export function isValidUtr(v: string): boolean {
  return /^[A-Za-z0-9]{10,22}$/.test(v.trim());
}
