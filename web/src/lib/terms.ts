// Country-aware user-facing vocabulary (dual-country, infra/regional-support.md §E).
// IN keeps the familiar "society"/"flat"; US reads natively as "community"/"unit".
// Only human-visible COPY uses these — never identifiers, routes, or table/field names
// (those stay `society`/`societyId`/`flatNo` everywhere).

import type { Country } from "./types";

export type Terms = {
  /** The verified community. */
  community: string;
  communityCap: string;
  /** Plural, for "verified <neighbours> in …". */
  neighbours: string;
  /** A dwelling. */
  unit: string;
  unitCap: string;
};

const TERMS: Record<Country, Terms> = {
  IN: { community: "society", communityCap: "Society", neighbours: "neighbours", unit: "flat", unitCap: "Flat" },
  US: { community: "community", communityCap: "Community", neighbours: "neighbors", unit: "unit", unitCap: "Unit" },
};

/** Vocabulary for a society's country; defaults to IN for unknown/legacy. */
export function terms(country: Country | null | undefined): Terms {
  return (country && TERMS[country]) || TERMS.IN;
}

/** Neutral vocabulary for country-less surfaces (logged-out marketing/landing). */
export const NEUTRAL_TERMS: Terms = TERMS.US;

/** India has one fixed offset (+05:30), shared only with Sri Lanka. */
export function countryFromOffset(offsetMinutes: number): Country {
  return offsetMinutes === -330 ? "IN" : "US";
}

/** The country whose words and money apply to this person: their society's, else their phone's, else the browser clock's. */
export function countryOf(
  memberships: readonly { status: string; country: Country }[],
  phone: string | null | undefined,
  offsetMinutes: number = new Date().getTimezoneOffset(),
): Country {
  const m = memberships.find((x) => x.status === "approved") ?? memberships[0];
  if (m) return m.country;
  if (phone?.startsWith("+91")) return "IN";
  if (phone?.startsWith("+1")) return "US";
  return countryFromOffset(offsetMinutes);
}

let active: Country = typeof window === "undefined" ? "IN" : countryFromOffset(new Date().getTimezoneOffset());

/** Set by SessionProvider whenever the account or active society changes, so lib code speaks the same way as the pages. */
export function setCopyCountry(c: Country): void {
  active = c;
}
export function copyCountry(): Country {
  return active;
}

const US_WORDS: [RegExp, string][] = [
  [/\bgated society\b/g, "community"],
  [/\bsocieties\b/g, "communities"],
  [/\bSocieties\b/g, "Communities"],
  [/\bsociety\b/g, "community"],
  [/\bSociety\b/g, "Community"],
  [/\bflats\b/g, "units"],
  [/\bflat\b/g, "unit"],
  [/\bFlat\b/g, "Unit"],
  [/\bneighbour/g, "neighbor"],
  [/\bNeighbour/g, "Neighbor"],
];

/**
 * Our own copy, written in the India wording, in the words of `country`.
 * Never pass user content (society names, messages, listing text) through it.
 */
export function loc(text: string, country: Country = active): string {
  if (country !== "US") return text;
  return US_WORDS.reduce((s, [re, w]) => s.replace(re, w), text);
}

/** The viewer's own browser timezone, for platform-wide screens that have no society. */
export function viewerZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}
