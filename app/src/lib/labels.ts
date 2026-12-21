import { type Country, formatMoney } from "./format";
import type { Booking, DisputeCategory, NextAction, PricingUnit } from "./types";
import { loc } from "./terms";

export function priceLine(l: { isFree?: boolean; hourlyPaise: number | null; dailyPaise: number | null; weekendPaise: number | null; country?: Country }) {
  if (l.isFree) return "Free";
  const parts: string[] = [];
  if (l.hourlyPaise) parts.push(`${formatMoney(l.hourlyPaise, l.country)}/hr`);
  if (l.dailyPaise) parts.push(`${formatMoney(l.dailyPaise, l.country)}/day`);
  if (l.weekendPaise) parts.push(`${formatMoney(l.weekendPaise, l.country)}/weekend`);
  return parts.join(" · ") || "Price on request";
}

/** A booking fee for display: "Free" when nothing is charged (free listings), else the currency. */
export function feeLabel(feePaise: number | null | undefined, country: Country = "IN"): string {
  return feePaise === 0 ? "Free" : formatMoney(feePaise, country);
}

export const PRICING_LABEL: Record<PricingUnit, string> = {
  hourly: "Per hour",
  daily: "Per day",
  weekend: "Weekend",
};

/** One-line "what now" copy for each nextAction, from the caller's point of view. */
export const NEXT_ACTION_LABEL: Record<NextAction, string> = {
  accept_or_decline: "Accept or decline this request",
  wait_lender: "Waiting for the lender to respond",
  pay: "Pay the rental fee",
  confirm_payment: "Confirm you received the payment",
  wait_payment: "Waiting for payment",
  handover_inspect: "Take handover photos & checklist",
  handover_ack: "Check the other side's handover photos",
  wait_handover: "Waiting for the other side's handover",
  return_inspect: "Take return photos & checklist",
  review_return: "Review the returned item",
  wait_review: "Lender is reviewing the return",
  respond_dispute: "Respond to the dispute",
  accept_offer: "Settlement offer waiting",
  wait_ruling: "Waiting for the society admin's ruling",
  refund_deposit: "Refund the deposit",
  confirm_refund: "Confirm you got the deposit back",
  pay_award: "Pay the dispute award",
  confirm_award: "Confirm you received the award",
  rate: "Rate this booking",
};

export function nextActionLabel(b: Pick<Booking, "nextAction">): string | null {
  return b.nextAction ? loc(NEXT_ACTION_LABEL[b.nextAction] ?? b.nextAction.replace(/_/g, " ")) : null;
}

/** Actions that are just waiting on someone else. */
export function isWaiting(a: NextAction | null): boolean {
  return !a || a.startsWith("wait_");
}

export const DISPUTE_CATEGORIES: { key: DisputeCategory; label: string }[] = [
  { key: "damage", label: "Damage" },
  { key: "missing_part", label: "Missing part" },
  { key: "not_returned", label: "Not returned" },
  { key: "not_as_described", label: "Not as described" },
  { key: "late", label: "Late" },
];

export function disputeCategoryLabel(c: string): string {
  return DISPUTE_CATEGORIES.find((d) => d.key === c)?.label ?? c;
}

// Mirrors api/src/lib/categories.ts labels; unknown keys fall back to "pet_sitting" -> "Pet sitting".
const CATEGORY_LABELS: Record<string, string> = {
  power_tools: "Power tools",
  camera: "Cameras & lenses",
  camping: "Camping gear",
  baby: "Baby gear",
  party: "Party supplies",
  kitchen: "Kitchen appliances",
  sports: "Sports & fitness",
  baking: "Home baking",
  tutoring: "Tutoring",
  pet_sitting: "Pet sitting",
  home_assembly: "Home assembly & repairs",
};

export function categoryLabel(key: string): string {
  const known = CATEGORY_LABELS[key];
  if (known) return known;
  const words = key.replace(/_/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}
