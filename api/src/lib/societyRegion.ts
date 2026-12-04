import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { societies } from "../db/schema.js";
import { regionFor, type RegionConfig } from "./region.js";

/**
 * RegionConfig for a society by id (country → currency, `communityTerm`, payment phrasing).
 * Defaults to IN for unknown/legacy. Use in notices/emails so a US community never reads
 * "society"/"₹"/"UPI". Infrequent paths (notifications) — a small indexed lookup is fine.
 */
export async function regionOfSociety(societyId: string | null | undefined): Promise<RegionConfig> {
  if (!societyId) return regionFor("IN");
  const [s] = await db.select({ country: societies.country }).from(societies).where(eq(societies.id, societyId)).limit(1);
  return regionFor(s?.country);
}
