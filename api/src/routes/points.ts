import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { pointEvents, POINT_REASONS, users } from "../db/schema.js";
import { requireApprovedMember, unitLabels } from "../lib/authz.js";

const uuid = z.string().uuid();

export async function pointRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // My rewards: running total, how it breaks down, and the latest events.
  app.get("/points/me", { preHandler: requireAuth }, async (req) => {
    const me = req.userId!;
    const [[u], byReason, recent] = await Promise.all([
      db.select({ points: users.points }).from(users).where(eq(users.id, me)),
      db
        .select({ reason: pointEvents.reason, points: sql<number>`sum(${pointEvents.points})::int` })
        .from(pointEvents)
        .where(eq(pointEvents.userId, me))
        .groupBy(pointEvents.reason),
      db
        .select({ reason: pointEvents.reason, points: pointEvents.points, societyId: pointEvents.societyId, refType: pointEvents.refType, createdAt: pointEvents.createdAt })
        .from(pointEvents)
        .where(eq(pointEvents.userId, me))
        .orderBy(desc(pointEvents.id))
        .limit(20),
    ]);
    const breakdown = Object.fromEntries(POINT_REASONS.map((r) => [r, 0])) as Record<(typeof POINT_REASONS)[number], number>;
    for (const b of byReason) breakdown[b.reason] = b.points;
    return {
      total: u?.points ?? 0,
      breakdown,
      recent: recent.map((e) => ({ reason: e.reason, points: e.points, societyId: e.societyId, refType: e.refType, createdAt: e.createdAt.toISOString() })),
    };
  });

  // Society leaderboard: the top earners in one society, plus the caller's own rank.
  app.get(
    "/points/leaderboard",
    { preHandler: requireAuth, schema: { querystring: z.object({ societyId: uuid, limit: z.coerce.number().int().min(1).max(50).default(20) }) } },
    async (req) => {
      const me = req.userId!;
      const { societyId, limit } = req.query;
      await requireApprovedMember(me, societyId);

      const totals = db
        .select({ userId: pointEvents.userId, pts: sql<number>`sum(${pointEvents.points})::int`.as("pts") })
        .from(pointEvents)
        .where(eq(pointEvents.societyId, societyId))
        .groupBy(pointEvents.userId)
        .as("totals");

      const top = await db
        .select({ userId: totals.userId, pts: totals.pts, displayName: users.displayName })
        .from(totals)
        .innerJoin(users, eq(users.id, totals.userId))
        .orderBy(desc(totals.pts))
        .limit(limit);

      const labels = await unitLabels(societyId, top.map((t) => t.userId));
      const entries = top.map((t, i) => {
        const l = labels.get(t.userId);
        return { rank: i + 1, userId: t.userId, displayName: t.displayName, towerName: l?.towerName ?? null, flatNo: l?.flatNo ?? null, points: t.pts, isMe: t.userId === me };
      });

      // My own standing, even when I'm below the cut.
      const [mine] = await db
        .select({ pts: sql<number>`coalesce(sum(${pointEvents.points}), 0)::int` })
        .from(pointEvents)
        .where(and(eq(pointEvents.societyId, societyId), eq(pointEvents.userId, me)));
      const myPoints = mine?.pts ?? 0;
      let myRank: number | null = null;
      if (myPoints > 0) {
        const [{ ahead }] = await db
          .select({ ahead: sql<number>`count(*)::int` })
          .from(totals)
          .where(sql`${totals.pts} > ${myPoints}`);
        myRank = ahead + 1;
      }

      return { entries, me: { points: myPoints, rank: myRank } };
    },
  );
}
