import { and, desc, eq, inArray } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireAuth } from "../auth/plugin.js";
import { db, type Tx } from "../db/index.js";
import { listings, memberships, removalRequests, societies, users } from "../db/schema.js";
import { isPlatformAdmin, requireSocietyAdmin } from "../lib/authz.js";
import { conflict, forbidden, notFound } from "../lib/errors.js";
import { notifyUsers } from "../lib/notify.js";
import { membershipById } from "../lib/users.js";

// Member removal with co-admin approval (api/ROUTES.md "Member removal").
// A community admin removes an approved RESIDENT. Immediate when the caller is the
// sole admin or a platform admin; otherwise it needs ANY ONE other admin to approve.
// Admins are never removed here (platform-only).

const idParams = z.object({ id: z.string().uuid() });
const reasonBody = z.object({ reason: z.string().trim().max(1000).optional() }).optional();

/** Approved society_admin user ids for a society, optionally excluding one (the initiator). */
async function adminIds(societyId: string, except?: string): Promise<string[]> {
  const rows = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.societyId, societyId), eq(memberships.role, "society_admin"), eq(memberships.status, "approved")));
  return rows.map((r) => r.userId).filter((u) => u !== except);
}

/** DB half of a removal: set the membership revoked + archive that member's listings here. */
async function revokeMember(tx: Tx, m: { id: string; userId: string; societyId: string }): Promise<boolean> {
  const upd = await tx
    .update(memberships)
    .set({ status: "revoked" })
    .where(and(eq(memberships.id, m.id), eq(memberships.status, "approved")))
    .returning({ id: memberships.id });
  if (!upd.length) return false;
  await tx
    .update(listings)
    .set({ status: "archived", updatedAt: new Date() })
    .where(and(eq(listings.ownerId, m.userId), eq(listings.societyId, m.societyId), inArray(listings.status, ["active", "paused"])));
  return true;
}

const REMOVED_SUBJECT = "Your BorrowVault membership was revoked";
const REMOVED_BODY = "A community admin removed you from the community. Your active listings there were taken down; bookings already in flight carry on.";

async function names(userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds)];
  const rows = ids.length ? await db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, ids)) : [];
  return new Map(rows.map((r) => [r.id, r.displayName]));
}

export async function removalRoutes(fastify: FastifyInstance) {
  const app = fastify.withTypeProvider<ZodTypeProvider>();

  // Initiate removal of a member. Immediate (sole/platform admin) or pending co-admin approval.
  app.post("/admin/memberships/:id/remove", { preHandler: requireAuth, schema: { params: idParams, body: reasonBody } }, async (req) => {
    const caller = req.userId!;
    const [m] = await db.select().from(memberships).where(eq(memberships.id, req.params.id)).limit(1);
    if (!m) throw notFound();
    await requireSocietyAdmin(caller, m.societyId);
    if (m.role === "society_admin") throw forbidden("admin_membership_platform_only");
    if (m.status !== "approved") throw conflict(`membership is ${m.status}`);

    const platform = await isPlatformAdmin(caller);
    const others = await adminIds(m.societyId, caller);

    if (platform || others.length === 0) {
      const ok = await db.transaction((tx) => revokeMember(tx, m));
      if (!ok) throw conflict("membership changed, reload");
      await notifyUsers([m.userId], REMOVED_SUBJECT, REMOVED_BODY, "/");
      return { removed: true, membership: await membershipById(m.id) };
    }

    // Needs another admin's approval.
    let rr: typeof removalRequests.$inferSelect;
    try {
      [rr] = await db
        .insert(removalRequests)
        .values({ societyId: m.societyId, targetMembershipId: m.id, targetUserId: m.userId, initiatedBy: caller, reason: req.body?.reason ?? null })
        .returning();
    } catch {
      throw conflict("a removal is already pending for this member");
    }
    const nm = await names([caller, m.userId]);
    const [soc] = await db.select({ name: societies.name }).from(societies).where(eq(societies.id, m.societyId));
    await notifyUsers(
      others,
      "A member removal needs your approval",
      `${nm.get(caller) ?? "An admin"} proposed removing ${nm.get(m.userId) ?? "a member"} from ${soc?.name ?? "your community"}. Approve or decline it in the admin console.`,
      `/admin/${m.societyId}?tab=members`,
    );
    return { removed: false, pending: true, removalRequest: await removalView(rr) };
  });

  // Approve (any other admin) → execute the removal.
  app.post("/admin/removal-requests/:id/approve", { preHandler: requireAuth, schema: { params: idParams } }, async (req) => {
    const caller = req.userId!;
    const [rr] = await db.select().from(removalRequests).where(eq(removalRequests.id, req.params.id)).limit(1);
    if (!rr) throw notFound();
    await requireSocietyAdmin(caller, rr.societyId);
    if (rr.status !== "pending") throw conflict(`removal is ${rr.status}`);
    if (caller === rr.initiatedBy && !(await isPlatformAdmin(caller))) throw forbidden("another admin must approve a removal you proposed");
    const [m] = await db.select().from(memberships).where(eq(memberships.id, rr.targetMembershipId)).limit(1);
    const ok = await db.transaction(async (tx) => {
      const marked = await tx
        .update(removalRequests)
        .set({ status: "approved", reviewedBy: caller, reviewedAt: new Date() })
        .where(and(eq(removalRequests.id, rr.id), eq(removalRequests.status, "pending")))
        .returning({ id: removalRequests.id });
      if (!marked.length) return false;
      if (m && m.status === "approved") await revokeMember(tx, m);
      return true;
    });
    if (!ok) throw conflict("removal already reviewed, reload");
    await notifyUsers([rr.targetUserId], REMOVED_SUBJECT, REMOVED_BODY, "/");
    await notifyUsers(
      [rr.initiatedBy].filter((u) => u !== caller),
      "The member removal you proposed was approved",
      "Another admin approved it, and the member was removed.",
      `/admin/${rr.societyId}?tab=members`,
    );
    return removalView({ ...rr, status: "approved", reviewedBy: caller, reviewedAt: new Date() });
  });

  // Decline (any other admin) or cancel (the initiator).
  for (const [path, next] of [
    ["reject", "rejected"],
    ["cancel", "cancelled"],
  ] as const) {
    app.post(`/admin/removal-requests/:id/${path}`, { preHandler: requireAuth, schema: { params: idParams } }, async (req) => {
      const caller = req.userId!;
      const [rr] = await db.select().from(removalRequests).where(eq(removalRequests.id, req.params.id)).limit(1);
      if (!rr) throw notFound();
      await requireSocietyAdmin(caller, rr.societyId);
      if (rr.status !== "pending") throw conflict(`removal is ${rr.status}`);
      const platform = await isPlatformAdmin(caller);
      if (path === "cancel" && caller !== rr.initiatedBy && !platform) throw forbidden("only the admin who proposed this can cancel it");
      const marked = await db
        .update(removalRequests)
        .set({ status: next, reviewedBy: caller, reviewedAt: new Date() })
        .where(and(eq(removalRequests.id, rr.id), eq(removalRequests.status, "pending")))
        .returning({ id: removalRequests.id });
      if (!marked.length) throw conflict("removal already reviewed, reload");
      if (path === "reject") {
        await notifyUsers([rr.initiatedBy].filter((u) => u !== caller), "A member removal you proposed was declined", "Another admin declined it; the member stays.", `/admin/${rr.societyId}?tab=members`);
      }
      return removalView({ ...rr, status: next, reviewedBy: caller, reviewedAt: new Date() });
    });
  }

  // Pending removals in a society (for the portal).
  app.get("/admin/societies/:id/removal-requests", { preHandler: requireAuth, schema: { params: idParams } }, async (req) => {
    await requireSocietyAdmin(req.userId!, req.params.id);
    const rows = await db
      .select()
      .from(removalRequests)
      .where(and(eq(removalRequests.societyId, req.params.id), eq(removalRequests.status, "pending")))
      .orderBy(desc(removalRequests.createdAt));
    return Promise.all(rows.map((r) => removalView(r)));
  });

  /** `RemovalRequest` (api/ROUTES.md). */
  async function removalView(rr: typeof removalRequests.$inferSelect) {
    const nm = await names([rr.targetUserId, rr.initiatedBy]);
    return {
      id: rr.id,
      societyId: rr.societyId,
      targetMembershipId: rr.targetMembershipId,
      targetName: nm.get(rr.targetUserId) ?? "",
      initiatorId: rr.initiatedBy,
      initiatorName: nm.get(rr.initiatedBy) ?? "",
      reason: rr.reason,
      status: rr.status,
      createdAt: rr.createdAt.toISOString(),
    };
  }
}
