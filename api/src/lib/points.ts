import { eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { pointEvents, type PointReason, users } from "../db/schema.js";

// Points awarded per action. Tuned so lending (the scarce, valuable act) is
// worth more than borrowing, and a 5-star rating rewards being a good neighbour.
export const POINTS: Record<PointReason, number> = {
  listing_created: 10,
  lent: 25,
  borrowed: 10,
  five_star: 15,
};

export const POINT_LABEL: Record<PointReason, string> = {
  listing_created: "Listed something",
  lent: "Lent to a neighbour",
  borrowed: "Borrowed from a neighbour",
  five_star: "Earned a 5-star rating",
};

/**
 * Idempotent award: inserts one ledger row per (userId, reason, refId) and bumps
 * the denormalised users.points only when a genuinely new row lands. Safe to call
 * more than once for the same action (the completion hook can fire twice).
 */
export async function awardPoints(i: {
  userId: string;
  reason: PointReason;
  societyId?: string | null;
  refType?: string | null;
  refId: string;
}): Promise<void> {
  const points = POINTS[i.reason];
  const [row] = await db
    .insert(pointEvents)
    .values({ userId: i.userId, reason: i.reason, points, societyId: i.societyId ?? null, refType: i.refType ?? null, refId: i.refId })
    .onConflictDoNothing()
    .returning({ id: pointEvents.id });
  if (row) {
    await db.update(users).set({ points: sql`${users.points} + ${points}` }).where(eq(users.id, i.userId));
  }
}

/** Never let a rewards write break the action that triggered it. */
export function awardPointsQuietly(i: Parameters<typeof awardPoints>[0]): void {
  void awardPoints(i).catch((err) => console.log(`[points] award failed: ${String(err)}`));
}
