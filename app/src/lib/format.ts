// Money + Asia/Kolkata formatting without relying on Hermes' Intl data.
// India has no DST, so IST is a fixed UTC+05:30 offset.
// No React Native imports here: Node runs this file directly in the tests.

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

// Region a society lives in; drives the currency amounts render in (mirrors api lib/region.ts).
export type Country = "IN" | "US";

/** Indian digit grouping: 12,34,567 */
function groupIndian(intStr: string): string {
  if (intStr.length <= 3) return intStr;
  const last3 = intStr.slice(-3);
  const rest = intStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/** US/Western digit grouping: 1,234,567 */
function groupWestern(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Integer minor units (paise for INR, cents for USD — both 1/100) in the society's
 * currency: ₹ with Indian grouping for IN, $ with Western grouping for US. Whole
 * amounts drop the decimals. IN output is byte-identical to the old formatPaise.
 */
export function formatMoney(minor: number | null | undefined, country: Country = "IN", opts: { decimals?: boolean } = {}): string {
  if (minor === null || minor === undefined || Number.isNaN(minor)) return "—";
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const showDecimals = opts.decimals ?? frac !== 0;
  const grouped = country === "US" ? groupWestern(String(whole)) : groupIndian(String(whole));
  const body = grouped + (showDecimals ? `.${String(frac).padStart(2, "0")}` : "");
  return `${neg ? "-" : ""}${country === "US" ? "$" : "₹"}${body}`;
}

/** @deprecated use formatMoney(minor, country). IN-only shim for sites with no society in scope. */
export function formatPaise(paise: number | null | undefined, opts: { decimals?: boolean } = {}): string {
  return formatMoney(paise, "IN", opts);
}

/** Bare currency symbol for the country, for labels like "Price (₹)". */
export function currencySymbol(country: Country = "IN"): string {
  return country === "US" ? "$" : "₹";
}

/** "350" / "350.5" / "₹1,200" / "$20" typed by a user → integer minor units (paise or cents), or null if invalid. */
export function rupeesToPaise(input: string): number | null {
  const s = input.replace(/[₹$,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [r, d = ""] = s.split(".");
  return Number(r) * 100 + Number(d.padEnd(2, "0"));
}

export function paiseToRupeesInput(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "";
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export type IstParts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const DEFAULT_TZ = "Asia/Kolkata";

/** Zone for times shown without an explicit one: the user's society's (set by AuthProvider), IST until then. */
let displayTz: string = DEFAULT_TZ;
export function setDisplayTimezone(tz: string | null | undefined): void {
  displayTz = tz || DEFAULT_TZ;
}
export function displayTimezone(): string {
  return displayTz;
}
const WEEKDAY_IDX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/**
 * Wall-clock parts of an instant in the given IANA zone (month 0-based). Asia/Kolkata
 * takes a fixed-offset fast path (no DST, no Intl dependency — keeps IST output
 * byte-identical and the Node tests working). Other zones use Intl.DateTimeFormat,
 * which the app polyfills with tz data at entry (lib/intl-polyfill), so a US society
 * renders DST-correct (America/New_York −5 winter / −4 summer).
 */
export function zonedParts(d: Date | string, tz: string = DEFAULT_TZ): IstParts {
  const date = typeof d === "string" ? new Date(d) : d;
  if (tz === DEFAULT_TZ) {
    const x = new Date(date.getTime() + IST_OFFSET_MS);
    return { year: x.getUTCFullYear(), month: x.getUTCMonth(), day: x.getUTCDate(), hour: x.getUTCHours(), minute: x.getUTCMinutes(), weekday: x.getUTCDay() };
  }
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return {
    year: +parts.year,
    month: +parts.month - 1,
    day: +parts.day,
    hour: +parts.hour % 24,
    minute: +parts.minute,
    weekday: WEEKDAY_IDX[parts.weekday] ?? 0,
  };
}

/** @deprecated use zonedParts(d, tz). IST wrapper. */
export function istParts(d: Date | string): IstParts {
  return zonedParts(d, DEFAULT_TZ);
}

/** Zone offset in ms (wall − UTC) at an instant; DST-aware for non-IST zones. */
function zoneOffsetMs(tz: string, date: Date): number {
  if (tz === DEFAULT_TZ) return IST_OFFSET_MS;
  const p = zonedParts(date, tz);
  const asUTC = Date.UTC(p.year, p.month, p.day, p.hour, p.minute);
  // zonedParts drops seconds; compare at minute resolution.
  return asUTC - Math.floor(date.getTime() / 60000) * 60000;
}

/** The UTC instant for a wall-clock time in the given zone (month 0-based). DST-aware. */
export function fromZoned(year: number, month: number, day: number, hour: number, minute: number, tz: string = DEFAULT_TZ): Date {
  if (tz === DEFAULT_TZ) return new Date(Date.UTC(year, month, day, hour, minute) - IST_OFFSET_MS);
  const asUTC = Date.UTC(year, month, day, hour, minute);
  return new Date(asUTC - zoneOffsetMs(tz, new Date(asUTC)));
}

/** @deprecated use fromZoned(...). IST wrapper. */
export function fromIst(year: number, month: number, day: number, hour: number, minute: number): Date {
  return fromZoned(year, month, day, hour, minute, DEFAULT_TZ);
}

function time12(hour: number, minute: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** "Sun 3 Nov, 10:00 AM" in the society's zone (defaults to IST). */
export function formatDateTime(iso: string | Date | null | undefined, tz: string = displayTz): string {
  if (!iso) return "—";
  const p = zonedParts(iso, tz);
  return `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month]}, ${time12(p.hour, p.minute)}`;
}

/** "Sun 3 Nov 2026" in the society's zone (defaults to IST). */
export function formatDate(iso: string | Date, tz: string = displayTz): string {
  const p = zonedParts(iso, tz);
  return `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month]} ${p.year}`;
}

/** "10:00 AM" in the society's zone (defaults to IST). */
export function formatTime(iso: string | Date, tz: string = DEFAULT_TZ): string {
  const p = zonedParts(iso, tz);
  return time12(p.hour, p.minute);
}

/** "23h 12m", "4m 05s", "2d 3h"; "0s" once passed. */
export function formatCountdown(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

export function formatStateLabel(state: string): string {
  return state.charAt(0) + state.slice(1).toLowerCase().replace(/_/g, " ");
}

/** Compact list/chat timestamp in the society's zone: "10:05 AM" today, "Mon 3 Nov" this year, else "3 Nov 2025". */
export function formatWhen(iso: string | Date, now: Date = new Date(), tz: string = displayTz): string {
  const p = zonedParts(iso, tz);
  const n = zonedParts(now, tz);
  if (p.year === n.year && p.month === n.month && p.day === n.day) return time12(p.hour, p.minute);
  if (p.year === n.year) return `${DAYS[p.weekday]} ${p.day} ${MONTHS[p.month]}`;
  return `${p.day} ${MONTHS[p.month]} ${p.year}`;
}
