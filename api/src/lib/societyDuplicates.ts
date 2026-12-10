import { and, eq, gte, inArray, lte, ne, or } from "drizzle-orm";
import { db } from "../db/index.js";
import { adminRequests, societies } from "../db/schema.js";
import { type DuplicateInput, classifyCandidate, type SocietyMatch } from "./societyMatch.js";
import { memberCountSql } from "./societyTier.js";

// Stopping two people from registering the same real-world society (ROUTES.md
// "Admin requests"). There is no DB UNIQUE that can express "same society" —
// names are free text and the same complex has many spellings — so this is a
// best-effort match used two ways:
//   1. a soft block at request time (POST /admin-requests, new_society), and
//   2. a hint shown to the platform admin reviewing the request.
// Neither is authoritative: the "submit anyway" path and the human reviewer
// both override it, because two genuinely different societies can share a name.
// The pure matching rules (name normalising, distance, reason) live in
// lib/societyMatch.ts; this module only does the candidate query.

export { GEO_MATCH_M, normalizeSocietyName } from "./societyMatch.js";
export type { DuplicateInput, SocietyMatch } from "./societyMatch.js";

// ~0.01° ≈ 1.1 km of latitude: a cheap bounding box to prefilter candidates
// before the exact haversine distance. Wide enough that GEO_MATCH_M never clips.
const BBOX_DELTA_DEG = 0.01;
const MAX_MATCHES = 10;

/**
 * Likely duplicates of a proposed society: existing live societies and other
 * residents' pending `new_society` requests that share its name (in the same
 * city/postcode) or sit within GEO_MATCH_M of its centre. Closest first.
 * `excludeRequestId` drops the request being reviewed from its own results.
 */
export async function findSocietyDuplicates(input: DuplicateInput, excludeRequestId?: string): Promise<SocietyMatch[]> {
  const latMin = input.centerLat - BBOX_DELTA_DEG;
  const latMax = input.centerLat + BBOX_DELTA_DEG;
  const lngMin = input.centerLng - BBOX_DELTA_DEG;
  const lngMax = input.centerLng + BBOX_DELTA_DEG;

  // Prefilter in SQL by same postcode, same city, or the geo bounding box; the
  // exact name/distance test runs in JS (names need normalising, which SQL can't).
  const socWhere = and(
    eq(societies.country, input.country),
    inArray(societies.status, ["onboarding", "live"]),
    or(
      eq(societies.postalCode, input.postalCode),
      eq(societies.city, input.city),
      and(gte(societies.centerLat, latMin), lte(societies.centerLat, latMax), gte(societies.centerLng, lngMin), lte(societies.centerLng, lngMax)),
    ),
  );
  const reqWhere = and(
    eq(adminRequests.kind, "new_society"),
    eq(adminRequests.status, "pending"),
    eq(adminRequests.country, input.country),
    excludeRequestId ? ne(adminRequests.id, excludeRequestId) : undefined,
    or(
      eq(adminRequests.postalCode, input.postalCode),
      eq(adminRequests.city, input.city),
      and(
        gte(adminRequests.centerLat, latMin),
        lte(adminRequests.centerLat, latMax),
        gte(adminRequests.centerLng, lngMin),
        lte(adminRequests.centerLng, lngMax),
      ),
    ),
  );

  const [socs, reqs] = await Promise.all([
    db
      .select({
        id: societies.id,
        name: societies.name,
        city: societies.city,
        postalCode: societies.postalCode,
        centerLat: societies.centerLat,
        centerLng: societies.centerLng,
        tier: societies.tier,
        memberCount: memberCountSql,
      })
      .from(societies)
      .where(socWhere)
      .limit(50),
    db
      .select({
        id: adminRequests.id,
        name: adminRequests.societyName,
        city: adminRequests.city,
        postalCode: adminRequests.postalCode,
        centerLat: adminRequests.centerLat,
        centerLng: adminRequests.centerLng,
      })
      .from(adminRequests)
      .where(reqWhere)
      .limit(50),
  ]);

  const matches: SocietyMatch[] = [];
  for (const s of socs) {
    const c = classifyCandidate(s, input);
    if (c) matches.push({ source: "society", id: s.id, name: s.name, city: s.city, postalCode: s.postalCode, societyId: s.id, tier: s.tier, memberCount: Number(s.memberCount), ...c });
  }
  for (const r of reqs) {
    const cand = { id: r.id, name: r.name ?? "", city: r.city, postalCode: r.postalCode, centerLat: r.centerLat, centerLng: r.centerLng };
    const c = classifyCandidate(cand, input);
    if (c) matches.push({ source: "pending_request", id: r.id, name: cand.name, city: r.city, postalCode: r.postalCode, ...c });
  }
  // Closest first; name-only matches (no distance) after the located ones.
  matches.sort((a, b) => (a.distanceM ?? Number.POSITIVE_INFINITY) - (b.distanceM ?? Number.POSITIVE_INFINITY));
  return matches.slice(0, MAX_MATCHES);
}
