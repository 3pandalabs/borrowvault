import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { OCCUPYING_STATES } from "../booking/states.js";
import { trustOf } from "../booking/view.js";
import { db } from "../db/index.js";
import { bookings, LISTING_REPORT_REASONS, listings, societies, users, type ChecklistItem } from "../db/schema.js";
import { approvedMembership, approvedSocietyIds, requireApprovedMember, requireSocietyAdmin, unitLabels } from "../lib/authz.js";
import { notBlockedWith } from "../lib/blocks.js";
import { CATEGORIES, CATEGORY_BY_KEY } from "../lib/categories.js";
import { DomainError, forbidden, invalid, notFound } from "../lib/errors.js";
import { ownerStillMember, visibleListing, type ListingRow } from "../lib/listingAccess.js";
import { payoutOf } from "../lib/paymentRail.js";
import { type Country, regionFor, societyTimezone } from "../lib/region.js";
import { regionOfSociety } from "../lib/societyRegion.js";
import * as moderation from "../lib/moderation.js";
import { notifyAlertMatches } from "../lib/listingAlerts.js";
import { notifySocietyAdmins, notifyUsers } from "../lib/notify.js";
import { clientKey, registerRateLimit } from "../plugins/rateLimit.js";
import { assertPilotListingValues } from "../lib/pilot.js";
import { awardPointsQuietly } from "../lib/points.js";
import { societyTierAndCountry } from "../lib/societyTier.js";
import { parseKey, presignDownload } from "../plugins/r2.js";

const uuid = z.string().uuid();
const paise = z.number().int().nonnegative().max(100_000_000);

const checklistItem = z
  .object({
    id: z.string().regex(/^[a-z0-9_]{1,40}$/),
    label: z.string().trim().min(1).max(120),
    type: z.enum(["bool", "percent", "choice", "count", "text"]),
    options: z.array(z.string().trim().min(1).max(40)).min(2).max(10).optional(),
  })
  .refine((c) => c.type !== "choice" || (c.options?.length ?? 0) >= 2, "choice items need options");

const listingFields = {
  kind: z.enum(["item", "skill"]),
  category: z.string().max(40),
  title: z.string().trim().min(3).max(120),
  description: z.string().max(4000).default(""),
  isFree: z.boolean().default(false),
  hourlyPaise: paise.nullable().optional(),
  dailyPaise: paise.nullable().optional(),
  weekendPaise: paise.nullable().optional(),
  depositPaise: paise,
  replacementValuePaise: paise.nullable().optional(),
  checklistTemplate: z.array(checklistItem).max(30),
  requiredPhotoSlots: z.array(z.string().regex(/^[a-z0-9_]{1,40}$/)).max(12),
  photoKeys: z.array(z.string().max(300)).max(10),
  videoKey: z.string().max(300).nullable().optional(),
};

const createBody = z.object({ societyId: uuid, ...listingFields });
const patchBody = z
  .object({
    ...Object.fromEntries(Object.entries(listingFields).map(([k, v]) => [k, (v as z.ZodTypeAny).optional()])),
    status: z.enum(["active", "paused", "archived"]).optional(),
  })
  .partial() as z.ZodType<Partial<z.infer<typeof createBody>> & { status?: "active" | "paused" | "archived" }>;

type ListingInput = Omit<z.infer<typeof createBody>, "societyId">;

/** Validates and normalises a full listing (after merging a PATCH). Throws 400. */
function normalise(l: ListingInput, ownerId: string): ListingInput {
  const preset = CATEGORY_BY_KEY.get(l.category);
  if (!preset) throw invalid(`unknown category; see GET /categories`);
  if (preset.kind !== l.kind) throw invalid(`category ${l.category} is for ${preset.kind} listings`);
  if (moderation.prohibitedTerm(l.title, l.description)) throw invalid("prohibited_item");
  if (l.isFree) {
    // Free: any prices sent are ignored (a PATCH to free clears the stored ones).
    l = { ...l, hourlyPaise: null, dailyPaise: null, weekendPaise: null };
  } else if (l.hourlyPaise == null && l.dailyPaise == null && l.weekendPaise == null) {
    throw invalid("at least one price is required");
  }
  for (const k of l.photoKeys) {
    const p = parseKey(k);
    if (!p || p.kind !== "listing" || p.userId !== ownerId) throw invalid("photoKeys must be your own listing photo uploads");
  }
  if (l.videoKey) {
    const p = parseKey(l.videoKey);
    if (!p || p.kind !== "listing" || p.userId !== ownerId) throw invalid("videoKey must be your own upload");
  }
  if (l.kind === "skill") {
    // Skills: no deposit, no handover inspection.
    return { ...l, depositPaise: 0, replacementValuePaise: null, checklistTemplate: [], requiredPhotoSlots: [] };
  }
  if (l.requiredPhotoSlots.length < 1) throw invalid("items need at least one required photo slot");
  if (new Set(l.checklistTemplate.map((c) => c.id)).size !== l.checklistTemplate.length) throw invalid("checklist ids must be unique");
  if (new Set(l.requiredPhotoSlots).size !== l.requiredPhotoSlots.length) throw invalid("photo slots must be unique");
  if (l.replacementValuePaise != null && l.depositPaise > l.replacementValuePaise) {
    throw invalid("deposit cannot exceed the replacement value");
  }
  return l;
}

async function owners(rows: ListingRow[]) {
  const ownerIds = [...new Set(rows.map((r) => r.ownerId))];
  const us = ownerIds.length ? await db.select().from(users).where(inArray(users.id, ownerIds)) : [];
  const byId = new Map(us.map((u) => [u.id, u]));
  // Lender stats: counts only, no amounts.
  const stats = ownerIds.length
    ? await db
        .select({
          lenderId: bookings.lenderId,
          lentCount: sql<number>`count(*)::int`,
          neighboursHelped: sql<number>`count(distinct ${bookings.borrowerId})::int`,
        })
        .from(bookings)
        .where(and(inArray(bookings.lenderId, ownerIds), inArray(bookings.state, ["COMPLETED", "RESOLVED"])))
        .groupBy(bookings.lenderId)
    : [];
  const statsById = new Map(stats.map((x) => [x.lenderId, x]));
  const labels = new Map<string, Awaited<ReturnType<typeof unitLabels>>>();
  for (const s of new Set(rows.map((r) => r.societyId))) {
    labels.set(s, await unitLabels(s, [...new Set(rows.filter((r) => r.societyId === s).map((r) => r.ownerId))]));
  }
  return (r: ListingRow) => {
    const u = byId.get(r.ownerId);
    const l = labels.get(r.societyId)?.get(r.ownerId);
    return {
      id: r.ownerId,
      displayName: u?.displayName ?? "",
      towerName: l?.towerName ?? null,
      flatNo: l?.flatNo ?? null,
      trust: u ? trustOf(u) : { score: 0, completed: 0, disputesLost: 0, axes: null },
      lentCount: statsById.get(r.ownerId)?.lentCount ?? 0,
      neighboursHelped: statsById.get(r.ownerId)?.neighboursHelped ?? 0,
    };
  };
}

/** Society → {country, timezone} lookup for a batch of listings (one query), so prices and booking times render right. */
async function regionsOf(rows: ListingRow[]): Promise<(r: ListingRow) => { country: Country; timezone: string }> {
  const ids = [...new Set(rows.map((r) => r.societyId))];
  const ss = ids.length
    ? await db.select({ id: societies.id, country: societies.country, timezone: societies.timezone }).from(societies).where(inArray(societies.id, ids))
    : [];
  const byId = new Map(ss.map((s) => [s.id, { country: regionFor(s.country).country, timezone: societyTimezone(s) }]));
  return (r: ListingRow) => byId.get(r.societyId) ?? { country: "IN", timezone: "Asia/Kolkata" };
}

async function summary(r: ListingRow, owner: ReturnType<Awaited<ReturnType<typeof owners>>>, region: { country: Country; timezone: string }) {
  return {
    id: r.id,
    societyId: r.societyId,
    country: region.country,
    timezone: region.timezone,
    kind: r.kind,
    category: r.category,
    title: r.title,
    isFree: r.isFree,
    hourlyPaise: r.hourlyPaise,
    dailyPaise: r.dailyPaise,
    weekendPaise: r.weekendPaise,
    depositPaise: r.depositPaise,
    status: r.status,
    coverUrl: r.photoKeys[0] ? await presignDownload(r.photoKeys[0]) : null,
    hasVideo: !!r.videoKey,
    owner,
  };
}

async function full(r: ListingRow) {
  const [ownerOf, regionOf] = await Promise.all([owners([r]), regionsOf([r])]);
  const s = await summary(r, ownerOf(r), regionOf(r));
  return {
    ...s,
    description: r.description,
    replacementValuePaise: r.replacementValuePaise,
    checklistTemplate: r.checklistTemplate,
    requiredPhotoSlots: r.requiredPhotoSlots,
    photoKeys: r.photoKeys,
    photoUrls: await Promise.all(r.photoKeys.map((k) => presignDownload(k))),
    videoKey: r.videoKey,
    videoUrl: r.videoKey ? await presignDownload(r.videoKey) : null,
    removal: r.status === "removed" ? { note: r.removalNote ?? "", removedAt: (r.removedAt ?? r.updatedAt).toISOString() } : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}


export async function listingRoutes(fastify: FastifyInstance) {
  await registerRateLimit(fastify);
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const perUser = (req: FastifyRequest) => (req.userId ? `user:${req.userId}` : clientKey(req));

  // --- reports and admin takedown (api/ROUTES.md "Admin takedown") ----------

  app.post(
    "/listings/:id/report",
    {
      preHandler: requireAuth,
      config: { rateLimit: { max: 20, timeWindow: 3_600_000, keyGenerator: perUser } },
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({ reason: z.enum(LISTING_REPORT_REASONS), details: moderation.reportDetails }),
      },
    },
    async (req, reply) => {
      const me = req.userId!;
      const l = await visibleListing(req.params.id, me);
      if (l.ownerId === me) throw forbidden("cannot_report_own_listing");
      const r = await moderation.insertListingReport({
        listingId: l.id,
        societyId: l.societyId,
        reporterId: me,
        reason: req.body.reason,
        details: req.body.details ?? null,
      });
      if (!r) throw new DomainError("CONFLICT", "already_reported");
      void notifySocietyAdmins(
        l.societyId,
        "A listing was reported",
        "A resident reported a listing. Review it in the society console.",
        `/admin/${l.societyId}/reports`,
      );
      return reply.code(201).send({ id: r.id, status: r.status, createdAt: r.createdAt.toISOString() });
    },
  );

  app.post(
    "/admin/listings/:id/remove",
    {
      preHandler: requireAuth,
      schema: { params: z.object({ id: uuid }), body: z.object({ note: z.string().trim().min(5).max(1000) }) },
    },
    async (req) => {
      const me = req.userId!;
      const [l] = await db.select().from(listings).where(eq(listings.id, req.params.id)).limit(1);
      if (!l) throw notFound();
      await requireSocietyAdmin(me, l.societyId);
      if (l.status === "removed") return full(l);
      const row = await moderation.removeListing(l.id, me, req.body.note);
      const term = (await regionOfSociety(l.societyId)).communityTerm;
      void notifyUsers(
        [l.ownerId],
        "Your listing was removed",
        `A ${term} admin removed your listing "${l.title}". Note from the admin: ${req.body.note}`,
        `/listings/${l.id}`,
      );
      return full(row);
    },
  );

  app.get("/categories", async () => CATEGORIES);

  app.get(
    "/listings",
    {
      preHandler: requireAuth,
      schema: {
        querystring: z.object({
          societyId: uuid.optional(),
          kind: z.enum(["item", "skill"]).optional(),
          category: z.string().max(40).optional(),
          q: z.string().max(100).optional(),
          free: z.enum(["1", "0", "true", "false"]).optional(), // "1"/"true" = only free listings
          ownerId: z.literal("me").optional(), // my listings across societies, any status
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
      } else {
        societyIds = await approvedSocietyIds(me);
      }
      const term = q.q?.trim().replace(/[%_\\]/g, "\\$&");
      const where = q.ownerId === "me"
        ? and(eq(listings.ownerId, me), q.societyId ? eq(listings.societyId, q.societyId) : undefined)
        : societyIds.length
          ? and(
              inArray(listings.societyId, societyIds),
              eq(listings.status, "active"),
              // Hide listings whose owner left, was revoked or deleted, and anyone blocked either way.
              ownerStillMember,
              notBlockedWith(me, listings.ownerId),
            )
          : undefined;
      if (!where) return [];
      const rows = await db
        .select()
        .from(listings)
        .where(
          and(
            where,
            q.kind ? eq(listings.kind, q.kind) : undefined,
            q.category ? eq(listings.category, q.category) : undefined,
            q.free === "1" || q.free === "true" ? eq(listings.isFree, true) : undefined,
            term ? or(ilike(listings.title, `%${term}%`), ilike(listings.description, `%${term}%`)) : undefined,
          ),
        )
        .orderBy(desc(listings.createdAt))
        .limit(200);
      const [ownerOf, regionOf] = await Promise.all([owners(rows), regionsOf(rows)]);
      return Promise.all(rows.map((r) => summary(r, ownerOf(r), regionOf(r))));
    },
  );

  app.get("/listings/:id", { preHandler: requireAuth, schema: { params: z.object({ id: uuid }) } }, async (req) =>
    full(await visibleListing(req.params.id, req.userId!)),
  );

  app.post("/listings", { preHandler: requireAuth, schema: { body: createBody } }, async (req, reply) => {
    const me = req.userId!;
    const { societyId, ...input } = req.body;
    await requireApprovedMember(me, societyId);
    const l = normalise(input, me);
    const { tier, country: rawCountry } = await societyTierAndCountry(societyId);
    const country = regionFor(rawCountry).country;
    // A free listing with no deposit never receives money, so it needs no payout handle.
    if (!(l.isFree && l.depositPaise === 0)) {
      const [u] = await db
        .select({ upiVpa: users.upiVpa, payRail: users.payRail, payHandle: users.payHandle })
        .from(users)
        .where(eq(users.id, me));
      if (!u || !payoutOf(u, country)) {
        throw invalid(country === "US" ? "add your payout handle to your profile before lending" : "add your UPI ID to your profile before lending");
      }
    }
    assertPilotListingValues(tier, country, l);
    const [row] = await db
      .insert(listings)
      .values({
        societyId,
        ownerId: me,
        ...l,
        checklistTemplate: l.checklistTemplate as ChecklistItem[],
        hourlyPaise: l.hourlyPaise ?? null,
        dailyPaise: l.dailyPaise ?? null,
        weekendPaise: l.weekendPaise ?? null,
        replacementValuePaise: l.replacementValuePaise ?? null,
      })
      .returning();
    void notifyAlertMatches(row);
    awardPointsQuietly({ userId: me, reason: "listing_created", societyId, refType: "listing", refId: row.id });
    return reply.code(201).send(await full(row));
  });

  app.patch("/listings/:id", { preHandler: requireAuth, schema: { params: z.object({ id: uuid }), body: patchBody } }, async (req) => {
    const me = req.userId!;
    const current = await visibleListing(req.params.id, me);
    if (current.ownerId !== me) throw forbidden("only the owner can edit a listing");
    if (current.status === "removed") throw new DomainError("CONFLICT", "listing_removed");
    if (!(await approvedMembership(me, current.societyId))) throw notFound();
    const { status, ...patch } = req.body as Partial<z.infer<typeof createBody>> & { status?: "active" | "paused" | "archived" };
    delete (patch as { societyId?: string }).societyId;
    const merged = normalise(
      {
        kind: current.kind,
        category: current.category,
        title: current.title,
        description: current.description,
        isFree: current.isFree,
        hourlyPaise: current.hourlyPaise,
        dailyPaise: current.dailyPaise,
        weekendPaise: current.weekendPaise,
        depositPaise: current.depositPaise,
        replacementValuePaise: current.replacementValuePaise,
        checklistTemplate: current.checklistTemplate,
        requiredPhotoSlots: current.requiredPhotoSlots,
        photoKeys: current.photoKeys,
        videoKey: current.videoKey,
        ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      } as ListingInput,
      me,
    );
    // Only when the patch touches a capped value, so pausing/archiving always works.
    if (patch.depositPaise !== undefined || patch.replacementValuePaise !== undefined) {
      const { tier, country } = await societyTierAndCountry(current.societyId);
      assertPilotListingValues(tier, country, merged);
    }
    // Existing bookings keep their frozen checklist/slot snapshots.
    const [row] = await db
      .update(listings)
      .set({
        ...merged,
        checklistTemplate: merged.checklistTemplate as ChecklistItem[],
        hourlyPaise: merged.hourlyPaise ?? null,
        dailyPaise: merged.dailyPaise ?? null,
        weekendPaise: merged.weekendPaise ?? null,
        replacementValuePaise: merged.replacementValuePaise ?? null,
        ...(status ? { status } : {}),
        updatedAt: new Date(),
      })
      .where(eq(listings.id, current.id))
      .returning();
    return full(row);
  });

  app.get(
    "/listings/:id/availability",
    {
      preHandler: requireAuth,
      schema: {
        params: z.object({ id: uuid }),
        querystring: z.object({ from: z.string().datetime().optional(), to: z.string().datetime().optional() }),
      },
    },
    async (req) => {
      const l = await visibleListing(req.params.id, req.userId!);
      const from = req.query.from ? new Date(req.query.from) : new Date();
      const to = req.query.to ? new Date(req.query.to) : new Date(from.getTime() + 90 * 24 * 3_600_000);
      if (!(to > from)) throw invalid("to must be after from");
      const rows = await db
        .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt })
        .from(bookings)
        .where(
          and(
            eq(bookings.listingId, l.id),
            inArray(bookings.state, [...OCCUPYING_STATES]),
            sql`tstzrange(${bookings.startsAt}, ${bookings.endsAt}) && tstzrange(${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
          ),
        )
        .orderBy(asc(bookings.startsAt));
      return rows.map((r) => ({ startsAt: r.startsAt.toISOString(), endsAt: r.endsAt.toISOString() }));
    },
  );
}
