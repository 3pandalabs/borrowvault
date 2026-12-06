import { and, eq, ne } from "drizzle-orm";
import { db } from "../db/index.js";
import { listingAlerts, memberships, users } from "../db/schema.js";
import { blockedIdsFor } from "./blocks.js";
import { notifyUsers } from "./notify.js";

export const LISTING_ALERT_MAX = 10;

type AlertFilter = { category: string | null; q: string | null; kind: "item" | "skill" | null };
type ListingLike = { category: string; kind: "item" | "skill"; title: string; description: string };

/** Does a new listing match a saved alert? Empty filters match everything in the society. */
export function alertMatches(a: AlertFilter, l: ListingLike): boolean {
  if (a.category && a.category !== l.category) return false;
  if (a.kind && a.kind !== l.kind) return false;
  if (a.q) {
    const hay = `${l.title} ${l.description}`.toLowerCase();
    if (!hay.includes(a.q.toLowerCase())) return false;
  }
  return true;
}

/** Notifies residents whose saved alerts match a new listing. Never the owner, never a blocked pair, never non-members. Fire-and-forget. */
export async function notifyAlertMatches(l: ListingLike & { id: string; societyId: string; ownerId: string }): Promise<void> {
  try {
    const rows = await db
      .select({ userId: listingAlerts.userId, category: listingAlerts.category, q: listingAlerts.q, kind: listingAlerts.kind })
      .from(listingAlerts)
      .innerJoin(
        memberships,
        and(eq(memberships.userId, listingAlerts.userId), eq(memberships.societyId, listingAlerts.societyId), eq(memberships.status, "approved")),
      )
      .innerJoin(users, eq(users.id, listingAlerts.userId))
      .where(and(eq(listingAlerts.societyId, l.societyId), ne(listingAlerts.userId, l.ownerId)));
    const hits = new Set(rows.filter((r) => alertMatches(r, l)).map((r) => r.userId));
    if (!hits.size) return;
    const blocked = await blockedIdsFor(l.ownerId);
    const targets = [...hits].filter((id) => !blocked.has(id));
    if (targets.length) void notifyUsers(targets, "New listing you wanted", `A neighbour just listed "${l.title}".`, `/listings/${l.id}`);
  } catch (err) {
    console.log(`[alerts] failed: ${String(err)}`);
  }
}
