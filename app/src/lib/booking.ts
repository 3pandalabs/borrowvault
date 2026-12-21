import { Linking } from "react-native";
import type { BookingDetail, Inspection, InspectionPhase, PaymentInstruction } from "./types";
import { loc } from "./terms";

export function myInspection(b: BookingDetail, phase: InspectionPhase): Inspection | undefined {
  return b.inspections.find((i) => i.phase === phase && i.party === b.myRole);
}

export function otherInspection(b: BookingDetail, phase: InspectionPhase): Inspection | undefined {
  return b.inspections.find((i) => i.phase === phase && i.party !== b.myRole);
}

export function counterParty(b: BookingDetail) {
  return b.myRole === "lender" ? b.borrower : b.lender;
}

export const PRE_ACTIVE = new Set(["REQUESTED", "ACCEPTED", "DEPOSIT_HELD", "HANDOVER_PENDING"]);

/**
 * Open a payment instruction in the payee's app. We never build or alter the
 * link: the API owns amount, payee and note. Zelle has no link (returns null,
 * no error) — the UI shows the copy-the-handle instruction instead.
 */
export async function openPayment(p: PaymentInstruction | null | undefined): Promise<string | null> {
  if (!p) return "Payment link not available yet. Pull down to refresh.";
  if (!p.link) return null;
  try {
    await Linking.openURL(p.link);
    return null;
  } catch {
    return p.rail === "upi"
      ? "No UPI app found. Install Google Pay, PhonePe, Paytm or your bank's UPI app, then try again."
      : "Couldn't open your payment app. Copy the handle above and pay manually.";
  }
}

/** The payee handle to show ("pay priya@okicici" / "pay @jane"). */
export function payeeHandle(p: PaymentInstruction | null | undefined): string | null {
  return p?.handle ?? null;
}

/** Location flag for an inspection or media item (server-computed). */
export function fenceFlag(x: { withinGeofence: boolean; noLocation: boolean }): { label: string; ok: boolean } {
  if (x.noLocation) return { label: "📍 No location (no GPS fix)", ok: false };
  return x.withinGeofence ? { label: loc("📍 Inside society ✓"), ok: true } : { label: loc("📍 Outside society ⚠"), ok: false };
}
