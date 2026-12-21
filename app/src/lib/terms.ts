// Country-aware user-facing vocabulary (dual-country, infra/regional-support.md §E).
// IN keeps the familiar "society"/"flat"; US reads natively as "community"/"unit".
// Only human-visible COPY uses these — never identifiers, routes, or field names.

import type { Country } from "./types";

export type Terms = {
  community: string;
  communityCap: string;
  neighbours: string;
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

/** India has one fixed offset (+05:30), shared only with Sri Lanka. No Intl needed (Hermes). */
export function countryFromOffset(offsetMinutes: number): Country {
  return offsetMinutes === -330 ? "IN" : "US";
}

/** The country whose words and money apply to this person: their society's, else their phone's, else the device clock's. */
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

/** ID proofs an admin applicant can upload, as people in that country know them. */
export function idProofExamples(country: Country): string {
  return country === "US" ? "a driver's license, state ID or passport" : "a masked Aadhaar, PAN, passport or driving licence";
}

let active: Country = countryFromOffset(new Date().getTimezoneOffset());

/** Set by AuthProvider whenever the account changes, so lib code (error copy) speaks the same way as the screens. */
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
