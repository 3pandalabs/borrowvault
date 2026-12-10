import { haversineM } from "./geo.js";

// Pure side of duplicate-society detection (no env, no db, so it's unit-tested).
// The db query that feeds it lives in lib/societyDuplicates.ts.

/** Within this many metres of an existing centre, we treat it as the same complex. */
export const GEO_MATCH_M = 400;

/**
 * Canonical form for comparing society names: lower-cased, accent-folded,
 * punctuation dropped and whitespace collapsed. So "Prestige Lakeside-Habitat"
 * and "prestige  lakeside habitat" compare equal.
 */
export function normalizeSocietyName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip combining accents
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim();
}

export type DuplicateReason = "name" | "location" | "name_and_location";

export type SocietyMatch = {
  /** An already-live society, or another resident's pending registration. */
  source: "society" | "pending_request";
  /** society id, or admin_request id. */
  id: string;
  name: string;
  city: string | null;
  postalCode: string | null;
  /** Metres from the proposed centre (null if the other row has no usable centre). */
  distanceM: number | null;
  reason: DuplicateReason;
  /** source === "society" only. */
  societyId?: string;
  tier?: string;
  memberCount?: number;
};

export type DuplicateInput = {
  name: string;
  country: "IN" | "US";
  city: string;
  postalCode: string;
  centerLat: number;
  centerLng: number;
};

export type Candidate = {
  id: string;
  name: string;
  city: string | null;
  postalCode: string | null;
  centerLat: number | null;
  centerLng: number | null;
};

function sameArea(c: Candidate, input: DuplicateInput): boolean {
  if (c.postalCode && c.postalCode === input.postalCode) return true;
  return Boolean(c.city) && normalizeSocietyName(c.city!) === normalizeSocietyName(input.city);
}

/**
 * Decide whether a prefiltered candidate is a likely duplicate of the proposed
 * society: either the same name in the same area, or a centre within
 * {@link GEO_MATCH_M}. Returns the distance + reason, or null to drop it.
 */
export function classifyCandidate(c: Candidate, input: DuplicateInput): { distanceM: number | null; reason: DuplicateReason } | null {
  const nameEq = normalizeSocietyName(c.name) === normalizeSocietyName(input.name);
  const dist =
    c.centerLat != null && c.centerLng != null ? haversineM(input.centerLat, input.centerLng, c.centerLat, c.centerLng) : null;
  const near = dist != null && dist <= GEO_MATCH_M;
  const nameHit = nameEq && sameArea(c, input);
  if (!nameHit && !near) return null;
  return {
    distanceM: dist == null ? null : Math.round(dist),
    reason: nameHit && near ? "name_and_location" : nameHit ? "name" : "location",
  };
}
