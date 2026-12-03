// Money is integer minor units in the API (paise for INR, cents for USD — both
// 1/100); shown in the society's currency. Times are UTC ISO strings in the API;
// shown in Asia/Kolkata, because every party to a booking is in the same society
// and should read one clock.

import type { Country } from "./types";

export const TZ = "Asia/Kolkata";

const MONEY: Record<Country, Intl.NumberFormat> = {
  IN: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }),
  US: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2, minimumFractionDigits: 0 }),
};

/** Format integer minor units in the society's currency (IN → ₹ en-IN, US → $ en-US). */
export function formatMoney(minor: number | null | undefined, country: Country = "IN"): string {
  if (minor == null) return "—";
  return (MONEY[country] ?? MONEY.IN).format(minor / 100);
}

/** Bare currency symbol for the country, for labels like "Price (₹)". */
export function currencySymbol(country: Country = "IN"): string {
  return country === "US" ? "$" : "₹";
}

/** @deprecated use formatMoney(minor, country). Kept for sites with no society in scope. */
export function formatINR(paise: number | null | undefined): string {
  return formatMoney(paise, "IN");
}

/** "350" or "350.50" → 35000 / 35050. Returns null for blank/invalid input. */
export function rupeesToPaise(input: string): number | null {
  const s = input.trim().replace(/,/g, "");
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (paise == null) return "";
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

/**
 * Zone offset in ms (wall-clock − UTC) for an IANA zone at a given instant.
 * DST-aware (uses the browser's Intl tz data), so it's correct for America/New_York
 * in both summer and winter, not just fixed-offset zones like Asia/Kolkata.
 */
export function zoneOffsetMs(tz: string, date: Date): number {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const m: Record<string, string> = {};
  for (const part of p) if (part.type !== "literal") m[part.type] = part.value;
  const asUTC = Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour, +m.minute, +m.second);
  return asUTC - Math.floor(date.getTime() / 1000) * 1000;
}

/** Format a UTC ISO string in the society's timezone (defaults to IST). */
export function formatZoned(
  iso: string | null | undefined,
  tz: string = TZ,
  opts: { date?: boolean; time?: boolean } = {},
): string {
  if (!iso) return "—";
  const { date = true, time = true } = opts;
  return new Intl.DateTimeFormat(tz === TZ ? "en-IN" : "en-US", {
    timeZone: tz,
    ...(date ? { weekday: "short", day: "numeric", month: "short" } : {}),
    ...(time ? { hour: "numeric", minute: "2-digit", hour12: true } : {}),
  }).format(new Date(iso));
}

/** @deprecated use formatZoned(iso, society.timezone, opts). IST wrapper for IN-only sites. */
export function formatIST(iso: string | null | undefined, opts: { date?: boolean; time?: boolean } = {}): string {
  return formatZoned(iso, TZ, opts);
}

export function formatRange(startIso: string, endIso: string, tz: string = TZ): string {
  return `${formatZoned(startIso, tz)} → ${formatZoned(endIso, tz)}`;
}

/** "in 23h 12m" / "4h ago". */
export function formatCountdown(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const ms = new Date(iso).getTime() - now;
  const abs = Math.abs(ms);
  const h = Math.floor(abs / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const d = Math.floor(h / 24);
  const txt = d >= 2 ? `${d}d ${h % 24}h` : `${h}h ${m}m`;
  return ms >= 0 ? `in ${txt}` : `${txt} ago`;
}

/**
 * <input type="datetime-local"> value ("YYYY-MM-DDTHH:mm") read as wall time in
 * the society's timezone, converted to a UTC ISO string. DST-aware: interpreting
 * it in the browser's own zone would book the wrong hour for anyone travelling,
 * and a fixed offset would be wrong for a US society on daylight time.
 */
export function zonedLocalToIso(local: string, tz: string = TZ): string {
  const asUTC = new Date(`${local}:00Z`).getTime();
  const off = zoneOffsetMs(tz, new Date(asUTC));
  return new Date(asUTC - off).toISOString();
}

/** UTC ISO → "YYYY-MM-DDTHH:mm" wall time in the society's timezone (for the input value). */
export function isoToZonedLocal(iso: string, tz: string = TZ): string {
  const d = new Date(iso);
  return new Date(d.getTime() + zoneOffsetMs(tz, d)).toISOString().slice(0, 16);
}

/** @deprecated use zonedLocalToIso(local, society.timezone). IST wrapper for IN-only sites. */
export function istLocalToIso(local: string): string {
  return zonedLocalToIso(local, TZ);
}

/** @deprecated use isoToZonedLocal(iso, society.timezone). IST wrapper for IN-only sites. */
export function isoToIstLocal(iso: string): string {
  return isoToZonedLocal(iso, TZ);
}

// Same pattern as the API's PATCH /me validation (ROUTES.md).
export const VPA_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export const PHONE_RE = /^(\+91[\s-]?)?[6-9]\d{9}$/;

// Dial codes we serve (dual-country, infra/regional-support.md §9). Phone is entered
// at signup before any society, so the user picks the dial code; we store E.164.
export const DIAL_CODES = [
  { code: "+91", label: "🇮🇳 +91", example: "98765 43210", national: /^[6-9]\d{9}$/ },
  { code: "+1", label: "🇺🇸 +1", example: "415 555 0199", national: /^\d{10}$/ },
] as const;
export type DialCode = (typeof DIAL_CODES)[number]["code"];

function nationalRe(dial: string): RegExp {
  return DIAL_CODES.find((d) => d.code === dial)?.national ?? DIAL_CODES[0].national;
}

/** Is `national` (digits, no dial code) valid for the chosen dial code? */
export function isValidNationalPhone(dial: string, national: string): boolean {
  return nationalRe(dial).test(national.replace(/[\s-]/g, ""));
}

/** dial code + national digits → E.164 ("+91XXXXXXXXXX" / "+1XXXXXXXXXX"). */
export function toE164(dial: string, national: string): string {
  return `${dial}${national.replace(/[\s-]/g, "")}`;
}

/** Split a stored E.164 phone back into [dial code, national digits] for editing. */
export function splitE164(phone: string): { dial: DialCode; national: string } {
  const p = phone.trim();
  if (p.startsWith("+1")) return { dial: "+1", national: p.slice(2) };
  if (p.startsWith("+91")) return { dial: "+91", national: p.slice(3) };
  return { dial: "+91", national: p.replace(/^\+/, "") };
}
