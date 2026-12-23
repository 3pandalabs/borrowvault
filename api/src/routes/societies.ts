import { and, asc, desc, eq, gt, ilike, inArray, isNull, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db } from "../db/index.js";
import { env } from "../env.js";
import { bookings, inviteCodes, listings, memberships, societies, towers, units, users } from "../db/schema.js";
import { approvedSocietyIds, isPlatformAdmin, isSocietyAdmin } from "../lib/authz.js";
import { selectClientKey } from "../lib/clientKey.js";
import { verifyTurnstile } from "../lib/turnstile.js";
import { conflict, invalid, notFound } from "../lib/errors.js";
import { sweepDueNominations } from "../lib/adminApproval.js";
import { notifyJoinRequest } from "../lib/notify.js";
import { assertEmailVerified } from "../lib/emailVerification.js";
import { assertRoomForMember, isPilot, pilotFull } from "../lib/pilot.js";
import { approvedMemberCount, memberCountSql } from "../lib/societyTier.js";
import { isValidUsHandle, normalizeHandle, PAY_RAILS } from "../lib/paymentRail.js";
import { regionFor } from "../lib/region.js";
import { UPI_VPA_RE } from "../lib/upi.js";
import { membershipById, membershipsOf, userView } from "../lib/users.js";
import { adminDocKey, listingPhotoKey, parseKey, presignDownload, presignUpload, proofKey } from "../plugins/r2.js";
import { phoneSchema } from "./auth.js";

const uuid = z.string().uuid();

export async function societyRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // --- profile -------------------------------------------------------------

  app.get("/me", { preHandler: requireAuth }, async (req) => {
    const [u] = await db.select().from(users).where(eq(users.id, req.userId!)).limit(1);
    if (!u || u.deletedAt) throw notFound();
    // Backstop for the worker's auto-approve sweep, so a nominee sees their new role.
    await sweepDueNominations({ requesterId: u.id });
    return { user: userView(u), memberships: await membershipsOf(u.id) };
  });

  app.patch(
    "/me",
    {
      preHandler: requireAuth,
      schema: {
        body: z
          .object({
            displayName: z.string().trim().min(1).max(120).optional(),
            phone: phoneSchema.optional(),
            upiVpa: z.string().regex(UPI_VPA_RE, "invalid UPI ID").nullable().optional(),
            // US payout: the rail a payee chose + their handle on it (dual-country §8).
            payRail: z.enum(PAY_RAILS).nullable().optional(),
            payHandle: z.string().trim().min(1).max(120).nullable().optional(),
            chatPushEnabled: z.boolean().optional(),
          })
          .superRefine((v, ctx) => {
            // Rail and handle are set or cleared together; the handle must be valid for the rail.
            if (v.payRail != null && (v.payHandle == null || !isValidUsHandle(v.payRail, v.payHandle))) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payHandle"], message: "invalid handle for the selected payment app" });
            }
            if (v.payHandle != null && v.payRail == null) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["payRail"], message: "choose a payment app for your handle" });
            }
          }),
      },
    },
    async (req) => {
      const patch = req.body;
      const [u] = await db
        .update(users)
        .set({
          ...(patch.displayName !== undefined ? { displayName: patch.displayName } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
          ...(patch.upiVpa !== undefined ? { upiVpa: patch.upiVpa } : {}),
          ...(patch.payRail !== undefined ? { payRail: patch.payRail } : {}),
          ...(patch.payHandle !== undefined ? { payHandle: patch.payHandle == null ? null : normalizeHandle(patch.payHandle) } : {}),
          ...(patch.chatPushEnabled !== undefined ? { chatPushEnabled: patch.chatPushEnabled } : {}),
        })
        .where(and(eq(users.id, req.userId!), isNull(users.deletedAt)))
        .returning();
      if (!u) throw notFound();
      return { user: userView(u) };
    },
  );

  // --- public society lookup -------------------------------------------------

  app.get("/societies", { schema: { querystring: z.object({ q: z.string().max(100).optional() }) } }, async (req) => {
    const q = req.query.q?.trim();
    const rows = await db
      .select({ id: societies.id, name: societies.name, city: societies.city, country: societies.country, tier: societies.tier, memberCount: memberCountSql })
      .from(societies)
      .where(and(eq(societies.status, "live"), q ? ilike(societies.name, `%${q.replace(/[%_\\]/g, "\\$&")}%`) : undefined))
      .orderBy(asc(societies.name))
      .limit(50);
    // `full` only, never the count itself: this route is public.
    return rows.map((r) => ({ id: r.id, name: r.name, city: r.city, country: regionFor(r.country).country, tier: r.tier, full: pilotFull(r.tier, Number(r.memberCount)) }));
  });

  // Public invite landing (api/ROUTES.md "Invite landing"): society name + tower list only, no residents.
  app.get(
    "/societies/invite/:code",
    {
      schema: { params: z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/) }) },
    },
    async (req) => {
      const [row] = await db
        .select({ societyId: inviteCodes.societyId, towerId: inviteCodes.towerId, expiresAt: inviteCodes.expiresAt, name: societies.name, city: societies.city, country: societies.country })
        .from(inviteCodes)
        .innerJoin(societies, eq(societies.id, inviteCodes.societyId))
        .where(and(eq(inviteCodes.code, req.params.code), eq(societies.status, "live")))
        .limit(1);
      if (!row || row.expiresAt.getTime() <= Date.now()) throw notFound();
      const ts = await db.select({ id: towers.id, name: towers.name }).from(towers).where(eq(towers.societyId, row.societyId)).orderBy(asc(towers.name));
      return { societyId: row.societyId, name: row.name, city: row.city, country: regionFor(row.country).country, towerId: row.towerId, towers: ts };
    },
  );

  app.get("/societies/:id/towers", { schema: { params: z.object({ id: uuid }) } }, async (req) => {
    const [s] = await db.select({ id: societies.id }).from(societies).where(and(eq(societies.id, req.params.id), eq(societies.status, "live")));
    if (!s) throw notFound();
    return db.select({ id: towers.id, name: towers.name }).from(towers).where(eq(towers.societyId, s.id)).orderBy(asc(towers.name));
  });

  app.post(
    "/societies/:id/join",
    {
      preHandler: requireAuth,
      schema: {
        params: z.object({ id: uuid }),
        body: z.object({
          inviteCode: z.string().trim().max(32).optional(),
          towerId: uuid,
          flatNo: z.string().trim().min(1).max(20),
          occupancy: z.enum(["owner", "tenant", "family"]),
          proofKey: z.string().max(300).optional(),
          // Cloudflare Turnstile token (lib/turnstile.ts). Ignored when disabled.
          turnstileToken: z.string().max(2048).optional(),
        }),
      },
    },
    async (req, reply) => {
      await assertEmailVerified(req.userId!);
      const societyId = req.params.id;
      const b = req.body;
      if (!(await verifyTurnstile(b.turnstileToken, selectClientKey(req, env.INTERNAL_SHARED_SECRET), "join_society", (m) => req.log.warn(m)))) {
        return reply.code(403).send({ error: "bot_check_failed", code: "FORBIDDEN" });
      }
      const [s] = await db.select().from(societies).where(and(eq(societies.id, societyId), eq(societies.status, "live")));
      if (!s) throw notFound();
      // A full pilot can't approve anyone, so don't queue a request it can't grant.
      if (isPilot(s.tier)) assertRoomForMember(s.tier, await approvedMemberCount(societyId));
      const [t] = await db.select().from(towers).where(and(eq(towers.id, b.towerId), eq(towers.societyId, societyId)));
      if (!t) throw invalid("unknown tower");
      if (b.proofKey) {
        const pk = parseKey(b.proofKey);
        if (!pk || pk.kind !== "proof" || pk.userId !== req.userId) throw invalid("invalid proofKey");
      }

      let via = "request";
      let inviteCodeId: string | null = null;
      if (b.inviteCode) {
        const [code] = await db
          .select()
          .from(inviteCodes)
          .where(
            and(
              eq(inviteCodes.code, b.inviteCode.toUpperCase()),
              eq(inviteCodes.societyId, societyId),
              eq(inviteCodes.towerId, t.id),
              gt(inviteCodes.expiresAt, new Date()),
            ),
          );
        if (!code) throw invalid("invite code is invalid or expired for this tower");
        via = "invite";
        inviteCodeId = code.id;
      }

      const id = await db.transaction(async (tx) => {
        const flatNo = b.flatNo.toUpperCase();
        await tx.insert(units).values({ towerId: t.id, flatNo }).onConflictDoNothing();
        const [unit] = await tx.select().from(units).where(and(eq(units.towerId, t.id), eq(units.flatNo, flatNo)));

        const [existing] = await tx
          .select()
          .from(memberships)
          .where(and(eq(memberships.userId, req.userId!), eq(memberships.societyId, societyId)));
        if (existing && (existing.status === "pending" || existing.status === "approved")) {
          throw conflict(`you already have a ${existing.status} membership in this society`);
        }
        const values = {
          unitId: unit.id,
          occupancy: b.occupancy,
          via,
          inviteCodeId,
          proofKey: b.proofKey ?? null,
          status: "pending" as const,
          role: "resident" as const, // re-joining after a revoke never restores admin rights
          reviewNote: null,
          approvedBy: null,
          approvedAt: null,
        };
        if (existing) {
          // Re-apply after a rejection/revocation.
          await tx.update(memberships).set(values).where(eq(memberships.id, existing.id));
          return existing.id;
        }
        const [m] = await tx
          .insert(memberships)
          .values({ userId: req.userId!, societyId, ...values })
          .returning({ id: memberships.id });
        return m.id;
      });
      const view = await membershipById(id);
      // Fire-and-forget: the society's admins hear about it (api/ROUTES.md "Join request notice").
      void notifyJoinRequest({
        membershipId: id,
        societyId,
        societyName: s.name,
        requesterId: req.userId!,
        towerName: t.name,
        flatNo: b.flatNo.toUpperCase(),
      });
      return reply.code(201).send(view);
    },
  );

  // Founding-member onboarding card (web home). The caller's approved membership in
  // :id, plus the counts + invite code that card needs. 404 outside the caller's
  // approved societies. `isFounder` is purely cosmetic (societies.created_by).
  app.get(
    "/societies/:id/founding",
    { preHandler: requireAuth, schema: { params: z.object({ id: uuid }) } },
    async (req) => {
      const societyId = req.params.id;
      const [s] = await db
        .select({ createdBy: societies.createdBy, country: societies.country, tier: societies.tier })
        .from(societies)
        .where(and(eq(societies.id, societyId), eq(societies.status, "live")));
      if (!s) throw notFound();
      // Must be an approved member to see it (and to learn their tower). 404 otherwise.
      const [mine] = await db
        .select({ towerId: units.towerId })
        .from(memberships)
        .leftJoin(units, eq(units.id, memberships.unitId))
        .where(and(eq(memberships.userId, req.userId!), eq(memberships.societyId, societyId), eq(memberships.status, "approved")));
      if (!mine) throw notFound();

      const towerId = mine.towerId;
      const [listed] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(listings)
        .where(and(eq(listings.ownerId, req.userId!), eq(listings.societyId, societyId), inArray(listings.status, ["active", "paused"])));
      let inviteCode: string | null = null;
      if (towerId) {
        const [code] = await db
          .select({ code: inviteCodes.code })
          .from(inviteCodes)
          .where(and(eq(inviteCodes.societyId, societyId), eq(inviteCodes.towerId, towerId), gt(inviteCodes.expiresAt, new Date())))
          .orderBy(desc(inviteCodes.createdAt))
          .limit(1);
        inviteCode = code?.code ?? null;
      }
      return {
        isFounder: s.createdBy === req.userId,
        tier: s.tier,
        community: regionFor(s.country).communityTerm,
        memberCount: await approvedMemberCount(societyId),
        myListingCount: Number(listed?.n ?? 0),
        towerId,
        inviteCode,
      };
    },
  );

  // --- storage (proofs, listing photos, admin docs). Evidence uses /bookings/:id/media/* ---

  const PURPOSES = {
    proof: { mimes: ["application/pdf", "image/jpeg", "image/png"], max: 10 * 1024 * 1024 },
    listing_photo: { mimes: ["image/jpeg", "image/png", "image/webp"], max: 8 * 1024 * 1024 },
    // Optional short demo clip for a listing. Shares the listings/<userId>/ keyspace.
    listing_video: { mimes: ["video/mp4", "video/quicktime"], max: 80 * 1024 * 1024 },
    // Admin-request documents (RWA certificate, authorisation letter, ID proof).
    admin_doc: { mimes: ["application/pdf", "image/jpeg", "image/png"], max: 10 * 1024 * 1024 },
  } as const;
  const KEY_FOR = { proof: proofKey, listing_photo: listingPhotoKey, listing_video: listingPhotoKey, admin_doc: adminDocKey } as const;

  app.post(
    "/storage/presign",
    {
      preHandler: requireAuth,
      schema: {
        body: z.object({
          purpose: z.enum(["proof", "listing_photo", "listing_video", "admin_doc"]),
          mime: z.string().max(100),
          bytes: z.number().int().positive(),
        }),
      },
    },
    async (req) => {
      const rule = PURPOSES[req.body.purpose];
      if (!(rule.mimes as readonly string[]).includes(req.body.mime)) throw invalid(`mime must be one of ${rule.mimes.join(", ")}`);
      if (req.body.bytes > rule.max) throw invalid(`file must be at most ${rule.max / 1024 / 1024} MB`);
      const key = KEY_FOR[req.body.purpose](req.userId!, req.body.mime);
      return { key, uploadUrl: await presignUpload(key, req.body.mime, req.body.bytes) };
    },
  );

  app.get(
    "/storage/url",
    { preHandler: requireAuth, schema: { querystring: z.object({ key: z.string().min(1).max(300) }) } },
    async (req) => {
      const key = req.query.key;
      const parsed = parseKey(key);
      if (!parsed) throw notFound();
      const me = req.userId!;
      let allowed = parsed.userId === me;

      // A residence proof attached to a membership is viewable by that society's admins —
      // whether it's a `proof` key (resident join) or an `admin_doc` key (a founder's
      // residence proof, copied onto their membership). ID proofs are never a membership
      // proofKey, so they stay platform-only via the admin_doc branch below.
      if (!allowed && (parsed.kind === "proof" || parsed.kind === "admin_doc")) {
        const rows = await db.select({ societyId: memberships.societyId }).from(memberships).where(eq(memberships.proofKey, key));
        for (const r of rows) if (await isSocietyAdmin(me, r.societyId)) allowed = true;
      }
      if (!allowed && parsed.kind === "listing") {
        const mine = await approvedSocietyIds(me);
        if (mine.length) {
          const rows = await db
            .select({ societyId: listings.societyId })
            .from(listings)
            .where(sql`${listings.photoKeys} @> ${JSON.stringify([key])}::jsonb or ${listings.videoKey} = ${key}`);
          allowed = rows.some((r) => mine.includes(r.societyId));
        }
      } else if (!allowed && parsed.kind === "admin_doc") {
        // Identity documents: the uploader and platform admins only, never society admins.
        allowed = await isPlatformAdmin(me);
      } else if (!allowed && parsed.kind === "evidence") {
        const [b] = await db.select().from(bookings).where(eq(bookings.id, parsed.bookingId));
        if (b) {
          allowed =
            b.lenderId === me ||
            b.borrowerId === me ||
            ((b.state === "DISPUTED" || b.state === "RESOLVED") && (await isSocietyAdmin(me, b.societyId))) ||
            (await isPlatformAdmin(me));
        }
      }
      if (!allowed) throw notFound();
      return { url: await presignDownload(key) };
    },
  );
}
