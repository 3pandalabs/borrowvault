import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { listings, memberships, users, wantedOffers, wantedRequests, WANTED_STATUSES } from "../db/schema.js";
import { approvedMembership, approvedSocietyIds, requireApprovedMember, unitLabels } from "../lib/authz.js";
import { blockedEitherWay, blockedIdsFor, notBlockedWith } from "../lib/blocks.js";
import { CATEGORY_BY_KEY } from "../lib/categories.js";
import { DomainError, forbidden, invalid, notFound } from "../lib/errors.js";
import * as moderation from "../lib/moderation.js";
import { notifyUsers } from "../lib/notify.js";
import { clientKey, registerRateLimit } from "../plugins/rateLimit.js";

const uuid = z.string().uuid();
type Row = typeof wantedRequests.$inferSelect;

const createBody = z
  .object({
    societyId: uuid,
    kind: z.enum(["item", "skill"]),
    category: z.string().max(40),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(2000).default(""),
    neededFrom: z.string().datetime().optional(),
    neededUntil: z.string().datetime().optional(),
  })
  .refine((b) => !b.neededFrom || !b.neededUntil || new Date(b.neededUntil) > new Date(b.neededFrom), "neededUntil must be after neededFrom");

const iso = (d: Date | null) => (d ? d.toISOString() : null);

async function views(rows: Row[], me: string) {
  const ids = rows.map((r) => r.id);
  const reqIds = [...new Set(rows.map((r) => r.requesterId))];
  const us = reqIds.length ? await db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, reqIds)) : [];
  const name = new Map(us.map((u) => [u.id, u.displayName]));
  const counts = ids.length
    ? await db
        .select({ wantedId: wantedOffers.wantedId, n: sql<number>`count(*)::int`, mine: sql<number>`count(*) filter (where ${wantedOffers.ownerId} = ${me})::int` })
        .from(wantedOffers)
        .where(inArray(wantedOffers.wantedId, ids))
        .groupBy(wantedOffers.wantedId)
    : [];
  const c = new Map(counts.map((x) => [x.wantedId, x]));
  const labels = new Map<string, Awaited<ReturnType<typeof unitLabels>>>();
  for (const s of new Set(rows.map((r) => r.societyId))) {
    labels.set(s, await unitLabels(s, [...new Set(rows.filter((r) => r.societyId === s).map((r) => r.requesterId))]));
  }
  return rows.map((r) => {
    const l = labels.get(r.societyId)?.get(r.requesterId);
    return {
      id: r.id,
      societyId: r.societyId,
      kind: r.kind,
      category: r.category,
      title: r.title,
      description: r.description,
      neededFrom: iso(r.neededFrom),
      neededUntil: iso(r.neededUntil),
      status: r.status,
      requester: { id: r.requesterId, displayName: name.get(r.requesterId) ?? "", towerName: l?.towerName ?? null, flatNo: l?.flatNo ?? null },
      offerCount: c.get(r.id)?.n ?? 0,
      iOffered: (c.get(r.id)?.mine ?? 0) > 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  });
}

/** Loads a wanted request the caller may see (approved member, not blocked with the requester). 404 otherwise. */
async function visibleWanted(id: string, me: string): Promise<Row> {
  const [w] = await db.select().from(wantedRequests).where(eq(wantedRequests.id, id)).limit(1);
  if (!w) throw notFound();
  if (!(await approvedMembership(me, w.societyId))) throw notFound();
  if (w.requesterId !== me && (await blockedEitherWay(me, w.requesterId))) throw notFound();
  return w;
}

export async function wantedRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const perUser = (req: FastifyRequest) => (req.userId ? `user:${req.userId}` : clientKey(req));

  app.get(
    "/wanted",
    {
      preHandler: requireAuth,
      schema: {
        querystring: z.object({
          societyId: uuid.optional(),
          kind: z.enum(["item", "skill"]).optional(),
          category: z.string().max(40).optional(),
          status: z.enum(WANTED_STATUSES).default("open"),
          mine: z.enum(["1", "true"]).optional(),
        }),
      },
    },
    async (req) => {
      const me = req.userId!;
      const q = req.query;
      let societyIds: string[];
      if (q.societyId) {
        await requireApprovedMember(me, q.societyId);
        societyIds = [q.societyId];
      } else societyIds = await approvedSocietyIds(me);
      if (!societyIds.length) return [];
      const mine = q.mine === "1" || q.mine === "true";
      const rows = await db
        .select()
        .from(wantedRequests)
        .where(
          and(
            inArray(wantedRequests.societyId, societyIds),
            eq(wantedRequests.status, q.status),
            mine ? eq(wantedRequests.requesterId, me) : notBlockedWith(me, wantedRequests.requesterId),
            q.kind ? eq(wantedRequests.kind, q.kind) : undefined,
            q.category ? eq(wantedRequests.category, q.category) : undefined,
          ),
        )
        .orderBy(desc(wantedRequests.createdAt))
        .limit(200);
      return views(rows, me);
    },
  );

  app.get("/wanted/:id", { preHandler: requireAuth, schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const me = req.userId!;
    const w = await visibleWanted(req.params.id, me);
    const [v] = await views([w], me);
    // The requester sees every offer; others see only their own.
    const offers = await db
      .select({ id: wantedOffers.id, ownerId: wantedOffers.ownerId, displayName: users.displayName, listingId: wantedOffers.listingId, message: wantedOffers.message, createdAt: wantedOffers.createdAt })
      .from(wantedOffers)
      .innerJoin(users, eq(users.id, wantedOffers.ownerId))
      .where(and(eq(wantedOffers.wantedId, w.id), w.requesterId === me ? undefined : eq(wantedOffers.ownerId, me)))
      .orderBy(desc(wantedOffers.createdAt));
    return { ...v, offers: offers.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() })) };
  });

  app.post(
    "/wanted",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 10, timeWindow: 3_600_000, keyGenerator: perUser } },
      schema: { body: createBody },
    },
    async (req, reply) => {
      const me = req.userId!;
      const b = req.body;
      await requireApprovedMember(me, b.societyId);
      const preset = CATEGORY_BY_KEY.get(b.category);
      if (!preset) throw invalid("unknown category; see GET /categories");
      if (preset.kind !== b.kind) throw invalid(`category ${b.category} is for ${preset.kind} listings`);
      if (moderation.prohibitedTerm(b.title, b.description)) throw invalid("prohibited_item");
      const [row] = await db
        .insert(wantedRequests)
        .values({
          societyId: b.societyId,
          requesterId: me,
          kind: b.kind,
          category: b.category,
          title: b.title,
          description: b.description,
          neededFrom: b.neededFrom ? new Date(b.neededFrom) : null,
          neededUntil: b.neededUntil ? new Date(b.neededUntil) : null,
        })
        .returning();
      // Tell neighbours who already list something in this category (fire-and-forget).
      void (async () => {
        try {
          const owners = await db
            .selectDistinct({ id: listings.ownerId })
            .from(listings)
            .innerJoin(memberships, and(eq(memberships.userId, listings.ownerId), eq(memberships.societyId, listings.societyId), eq(memberships.status, "approved")))
            .where(and(eq(listings.societyId, b.societyId), eq(listings.category, b.category), eq(listings.status, "active")));
          const blocked = await blockedIdsFor(me);
          const targets = owners.map((o) => o.id).filter((id) => id !== me && !blocked.has(id));
          if (targets.length) void notifyUsers(targets, "A neighbour is looking for something you list", `Wanted: "${b.title}". Offer yours if it fits.`, `/wanted/${row.id}`);
        } catch (err) {
          console.log(`[wanted] notify failed: ${String(err)}`);
        }
      })();
      const [v] = await views([row], me);
      return reply.code(201).send(v);
    },
  );

  app.patch(
    "/wanted/:id",
    { preHandler: requireAuth, schema: { params: z.object({ id: uuid }), body: z.object({ status: z.enum(WANTED_STATUSES) }) } },
    async (req) => {
      const me = req.userId!;
      const w = await visibleWanted(req.params.id, me);
      if (w.requesterId !== me) throw forbidden("only the requester can change a request");
      const [row] = await db.update(wantedRequests).set({ status: req.body.status, updatedAt: new Date() }).where(eq(wantedRequests.id, w.id)).returning();
      const [v] = await views([row], me);
      return v;
    },
  );

  app.post(
    "/wanted/:id/offer",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 30, timeWindow: 3_600_000, keyGenerator: perUser } },
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({ listingId: uuid.optional(), message: z.string().trim().max(500).default("") }),
      },
    },
    async (req, reply) => {
      const me = req.userId!;
      const w = await visibleWanted(req.params.id, me);
      if (w.requesterId === me) throw invalid("cannot_offer_on_own_request");
      if (w.status !== "open") throw new DomainError("CONFLICT", "request_not_open");
      if (req.body.listingId) {
        const [l] = await db.select({ ownerId: listings.ownerId, societyId: listings.societyId, status: listings.status }).from(listings).where(eq(listings.id, req.body.listingId)).limit(1);
        if (!l || l.ownerId !== me || l.societyId !== w.societyId || l.status !== "active") throw invalid("listingId must be one of your active listings in this society");
      }
      const [row] = await db
        .insert(wantedOffers)
        .values({ wantedId: w.id, ownerId: me, listingId: req.body.listingId ?? null, message: req.body.message })
        .onConflictDoNothing()
        .returning();
      if (!row) throw new DomainError("CONFLICT", "already_offered");
      void notifyUsers([w.requesterId], "A neighbour can help", `Someone offered on your request "${w.title}".`, `/wanted/${w.id}`);
      return reply.code(201).send({ id: row.id, wantedId: row.wantedId, listingId: row.listingId, message: row.message, createdAt: row.createdAt.toISOString() });
    },
  );
}
