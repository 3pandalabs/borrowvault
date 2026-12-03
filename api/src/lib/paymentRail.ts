// Payment rails (Phase 1: no gateway, infra/regional-support.md §8). Every rail
// produces a link/instruction straight to the PAYEE'S OWN handle — the platform
// never holds money. IN pays over UPI (to a VPA); US pays over one of four
// no-custody P2P apps the payee chose. Zelle has no URL scheme, so its link is
// null and the user copies the handle. Pure: no DB/env, unit-testable.

import type { Country } from "./region.js";
import { buildUpiIntent, type UpiPurpose, UPI_VPA_RE } from "./upi.js";

/** US rails a payee can choose (users.pay_rail). UPI is implicit for IN (users.upi_vpa). */
export const PAY_RAILS = ["venmo", "zelle", "cashapp", "paypal"] as const;
export type UsRail = (typeof PAY_RAILS)[number];
export type Rail = "upi" | UsRail;

/** Same purposes as UPI; reused so notes/references stay identical across rails. */
export type PayPurpose = UpiPurpose;

export type PaymentInstruction = {
  rail: Rail;
  /** Tappable deep link, or null for rails with no URL scheme (Zelle). */
  link: string | null;
  /** Human instruction incl. amount, payee handle and the BV reference. */
  text: string;
  /** The payee handle to show and copy (VPA, username, $cashtag, email/phone). */
  handle: string;
  amountMinor: number;
};

/** Integer minor units -> "350.00" (paise for INR, cents for USD; both 1/100). Integer math only. */
export function minorToDecimal(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) throw new Error(`invalid minor amount: ${minor}`);
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}

const VENMO_RE = /^[A-Za-z0-9_-]{5,30}$/;
const CASHTAG_RE = /^[A-Za-z][A-Za-z0-9_]{0,19}$/;
const PAYPAL_RE = /^[A-Za-z0-9]{1,20}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const US_PHONE_RE = /^\+?1?\d{10}$/;

/** Strip a leading @ or $ a user may type; trim. The stored/handled form. */
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^[@$]/, "");
}

/** Validate a handle for a US rail (after normalizeHandle). Zelle accepts email or US phone. */
export function isValidUsHandle(rail: UsRail, raw: string): boolean {
  const s = normalizeHandle(raw);
  switch (rail) {
    case "venmo":
      return VENMO_RE.test(s);
    case "cashapp":
      return CASHTAG_RE.test(s);
    case "paypal":
      return PAYPAL_RE.test(s);
    case "zelle":
      return EMAIL_RE.test(s) || US_PHONE_RE.test(s.replace(/[\s()-]/g, ""));
  }
}

/** "BV-<first 8 of booking id>". Shared reference across rails and notices. */
export function payRef(bookingId: string): string {
  return `BV-${bookingId.slice(0, 8)}`;
}

/**
 * Effective payout for a party in a society: IN → UPI to their VPA; US → their
 * chosen rail + handle. Null when the party hasn't set the handle that country needs.
 */
export function payoutOf(
  p: { upiVpa: string | null; payRail: UsRail | null; payHandle: string | null },
  country: Country,
): { rail: Rail; handle: string } | null {
  if (country === "US") return p.payRail && p.payHandle ? { rail: p.payRail, handle: p.payHandle } : null;
  return p.upiVpa ? { rail: "upi", handle: p.upiVpa } : null;
}

/**
 * Build the instruction for paying `amountMinor` to `handle` over `rail`. Returns
 * null when there is nothing to pay (no handle, or amount <= 0). The handle must
 * already be valid for the rail (upi: UPI_VPA_RE; us: isValidUsHandle).
 */
export function buildPayment(i: {
  rail: Rail;
  handle: string;
  payeeName: string;
  amountMinor: number;
  bookingId: string;
  purpose: PayPurpose;
}): PaymentInstruction | null {
  if (!i.handle || i.amountMinor <= 0) return null;
  const h = i.rail === "upi" ? i.handle : normalizeHandle(i.handle);
  const amt = minorToDecimal(i.amountMinor);
  const ref = payRef(i.bookingId);
  const note = `${ref} ${i.purpose}`;
  const money = `${i.rail === "upi" ? "₹" : "$"}${amt}`;
  const base = { rail: i.rail, handle: h, amountMinor: i.amountMinor };

  switch (i.rail) {
    case "upi":
      if (!UPI_VPA_RE.test(h)) throw new Error("invalid UPI VPA");
      return {
        ...base,
        link: buildUpiIntent({ vpa: h, name: i.payeeName, amountPaise: i.amountMinor, bookingId: i.bookingId, purpose: i.purpose }),
        text: `Pay ${money} to ${h} via UPI`,
      };
    case "venmo":
      return {
        ...base,
        link:
          `https://venmo.com/?txn=pay&audience=private` +
          `&recipients=${encodeURIComponent(h)}&amount=${amt}&note=${encodeURIComponent(note)}`,
        text: `Pay ${money} to @${h} on Venmo (note: ${note})`,
      };
    case "cashapp":
      // Cash App's web link prefills the amount but carries no note — put the ref in the text.
      return { ...base, link: `https://cash.app/$${h}/${amt}`, text: `Pay ${money} to $${h} on Cash App — reference ${ref}` };
    case "paypal":
      // PayPal.Me path amount with a currency suffix forces USD.
      return { ...base, link: `https://paypal.me/${h}/${amt}USD`, text: `Pay ${money} to paypal.me/${h} — reference ${ref}` };
    case "zelle":
      // Zelle has no URL scheme: the user pays inside their bank app to this handle.
      return { ...base, link: null, text: `Send ${money} via Zelle to ${h} — reference ${ref}` };
  }
}
