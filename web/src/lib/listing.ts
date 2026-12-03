import { formatMoney } from "./format";
import type { Country, ListingSummary } from "./types";

export function priceLine(l: Pick<ListingSummary, "hourlyPaise" | "dailyPaise" | "weekendPaise" | "country"> & { isFree?: boolean }) {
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
