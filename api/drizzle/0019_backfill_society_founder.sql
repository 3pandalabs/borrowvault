-- Hand-written. IDEMPOTENT: runs on every container start, only touches NULL rows.
-- Backfill societies.created_by for societies that existed before 0018 added the column.
-- The founder is the society's first admin: the oldest approved society_admin membership,
-- ordered by coalesce(admin_since, approved_at, created_at) (same ordering the platform
-- "society admins" view uses). Societies with no approved admin, and ones created by a
-- direct POST /platform/societies, stay NULL — no founder attributed, no card shown.
UPDATE "societies" s
SET "created_by" = sub.user_id
FROM (
  SELECT DISTINCT ON (m.society_id) m.society_id, m.user_id
  FROM "memberships" m
  WHERE m.role = 'society_admin' AND m.status = 'approved'
  ORDER BY m.society_id, coalesce(m.admin_since, m.approved_at, m.created_at) ASC
) sub
WHERE s.id = sub.society_id AND s."created_by" IS NULL;
