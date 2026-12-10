// Regional configuration derived from a society's `country` (see infra/regional-support.md).
// One society lives in exactly one country; residents inherit it by joining. Everything
// region-specific (currency, payment rail, phone dial code, terminology, timezone) resolves
// from here so the rest of the code branches on a config, never on a hard-coded "IN".

export const COUNTRIES = ["IN", "US"] as const;

export type Country = (typeof COUNTRIES)[number];

export function isCountry(x: unknown): x is Country {
  return x === "IN" || x === "US";
}

export interface RegionConfig {
  country: Country;
  currency: "INR" | "USD";
  currencySymbol: "₹" | "$";
  locale: "en-IN" | "en-US";
  /** Which no-custody payout rail lenders use. */
  paymentRail: "upi" | "us_p2p";
  dialCode: "+91" | "+1";
  /** Validates a local phone number (national part, digits only, no dial code). */
  phoneNationalRe: RegExp;
  /** User-visible word for the verified community. Identifiers stay "society". */
  communityTerm: string;
  /** User-visible word for a dwelling. The schema keeps "flat"/unit columns. */
  unitTerm: string;
  /** Fallback IANA zone when a society has no explicit `timezone`. */
  defaultTimezone: string;
  /**
   * Cap on a pilot listing's deposit and replacement value, in minor units
   * (paise for INR, cents for USD — both 1/100). IN ₹5,000, US $2,000.
   */
  pilotMaxValueMinor: number;
}

const CONFIGS: Record<Country, RegionConfig> = {
  IN: {
    country: "IN",
    currency: "INR",
    currencySymbol: "₹",
    locale: "en-IN",
    paymentRail: "upi",
    dialCode: "+91",
    phoneNationalRe: /^[6-9]\d{9}$/,
    communityTerm: "society",
    unitTerm: "flat",
    defaultTimezone: "Asia/Kolkata",
    pilotMaxValueMinor: 500_000, // ₹5,000
  },
  US: {
    country: "US",
    currency: "USD",
    currencySymbol: "$",
    locale: "en-US",
    paymentRail: "us_p2p",
    dialCode: "+1",
    phoneNationalRe: /^\d{10}$/,
    communityTerm: "community",
    unitTerm: "unit",
    defaultTimezone: "America/New_York",
    pilotMaxValueMinor: 200_000, // $2,000
  },
};

/** Resolve the config for a country, defaulting to IN for unknown/legacy values. */
export function regionFor(country: string | null | undefined): RegionConfig {
  return isCountry(country) ? CONFIGS[country] : CONFIGS.IN;
}

/** How a user is told to pay/refund in their region: "via UPI" (IN) or "via your payment app" (US). */
export function payPhrase(country: string | null | undefined): string {
  return regionFor(country).paymentRail === "upi" ? "via UPI" : "via your payment app";
}

/** Effective timezone for a society: its explicit `timezone`, else the country default. */
export function societyTimezone(s: { country?: string | null; timezone?: string | null }): string {
  return s.timezone || regionFor(s.country).defaultTimezone;
}

/**
 * Format integer minor units (paise for INR, cents for USD — both 1/100) as a currency
 * string for the given country. Integer arithmetic only; no float rounding.
 */
export function formatMinor(minor: number, country: string | null | undefined): string {
  if (!Number.isSafeInteger(minor)) throw new Error(`invalid minor amount: ${minor}`);
  const cfg = regionFor(country);
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const body =
    frac === 0
      ? whole.toLocaleString(cfg.locale)
      : `${whole.toLocaleString(cfg.locale)}.${String(frac).padStart(2, "0")}`;
  return `${neg ? "-" : ""}${cfg.currencySymbol}${body}`;
}
