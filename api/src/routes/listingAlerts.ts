import { and, desc, eq, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { listingAlerts } from "../db/schema.js";
import { requireApprovedMember } from "../lib/authz.js";
import { CATEGORY_BY_KEY } from "../lib/categories.js";
import { DomainError, invalid, notFound } from "../lib/errors.js";
import { LISTING_ALERT_MAX } from "../lib/listingAlerts.js";
import { clientKey, registerRateLimit } from "../plugins/rateLimit.js";

const uuid = z.string().uuid();
const view = (r: typeof listingAlerts.$inferSelect) => ({
  id: r.id,
  societyId: r.societyId,
  category: r.category,
  q: r.q,
  kind: r.kind,
  createdAt: r.createdAt.toISOString(),
});

export async function listingAlertRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const perUser = (req: FastifyRequest) => (req.userId ? `user:${req.userId}` : clientKey(req));

  app.get("/listing-alerts", { preHandler: requireAuth }, async (req) => {
    const rows = await db.select().from(listingAlerts).where(eq(listingAlerts.userId, req.userId!)).orderBy(desc(listingAlerts.createdAt));
    return rows.map(view);
  });

  app.post(
    "/listing-alerts",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 30, timeWindow: 3_600_000, keyGenerator: perUser } },
      schema: {
        body: z.object({
          societyId: uuid,
          category: z.string().max(40).optional(),
          q: z.string().trim().min(2).max(60).optional(),
          kind: z.enum(["item", "skill"]).optional(),
        }),
      },
    },
    async (req, reply) => {
      const me = req.userId!;
      const b = req.body;
      await requireApprovedMember(me, b.societyId);
      if (!b.category && !b.q && !b.kind) throw invalid("set at least one of category, q or kind");
      if (b.category) {
        const preset = CATEGORY_BY_KEY.get(b.category);
        if (!preset) throw invalid("unknown category; see GET /categories");
        if (b.kind && preset.kind !== b.kind) throw invalid(`category ${b.category} is for ${preset.kind} listings`);
      }
      const [{ n }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(listingAlerts)
        .where(eq(listingAlerts.userId, me));
      if (n >= LISTING_ALERT_MAX) throw new DomainError("CONFLICT", "alert_limit_reached");
      const [row] = await db
        .insert(listingAlerts)
        .values({ userId: me, societyId: b.societyId, category: b.category ?? null, q: b.q ?? null, kind: b.kind ?? null })
        .returning();
      return reply.code(201).send(view(row));
    },
  );

  app.delete("/listing-alerts/:id", { preHandler: requireAuth, schema: { params: z.object({ id: uuid }) } }, async (req, reply) => {
    const gone = await db
      .delete(listingAlerts)
      .where(and(eq(listingAlerts.id, req.params.id), eq(listingAlerts.userId, req.userId!)))
      .returning({ id: listingAlerts.id });
    if (!gone.length) throw notFound();
    return reply.code(204).send();
  });
}
