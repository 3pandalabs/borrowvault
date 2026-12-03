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
