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
