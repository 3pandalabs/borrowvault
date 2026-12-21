# BorrowVault — repo conventions

Peer-to-peer item rental and micro-gigs **inside one verified gated society**. Fifth backend product at 3PandaLabs (after ReceiptCash, RentVault, RsvpVault and AdVault). Full design: `infra/blueprint.md`. API contract: `api/ROUTES.md`; change the contract first, then the code.

## Naming

**BorrowVault** everywhere. The product was named before anything was provisioned, so there is no copy/identifier split. Every identifier is lowercase `borrowvault`: repo, database, `borrowvault_app` role, R2 buckets (`borrowvault-evidence`, `borrowvault-backups`), Coolify resources (`borrowvault-api`, `borrowvault-worker`), Temporal task queue `borrowvault`, and the `/metrics` app key.

Hostnames, **all under one first label** (Cloudflare's per-app cert depends on it; see the knowledge_base CERTIFICATES gotcha):
`borrowvault.3pandalabs.com` (web) · `api.borrowvault.3pandalabs.com` (proxied) · `api-internal.borrowvault.3pandalabs.com` (DNS-only, for Worker → API).

## Layout

`api/` (Fastify 5 + Drizzle + Zod + JWT + Temporal worker) · `web/` (Next.js 16 on Cloudflare Workers: the whole product for residents and admins, including handover/return photo capture in `web/src/components/inspectionCapture.tsx`) · `android/` (Bubblewrap **Trusted Web Activity** over `borrowvault.3pandalabs.com`, like TransitVault: no app code, every web deploy updates it; signing, build and Play steps in `infra/play-store/README.md`) · `infra/` (runbooks + blueprint) · `app/` (**legacy** Expo app: not built or shipped any more; kept for reference and old installs, whose Expo push still works. Don't add features there).

Web capture is camera-first: each photo slot is an `<input accept="image/jpeg" capture="environment">`, re-encoded to JPEG on the device, SHA-256'd, stamped with a browser location fix when allowed, then presign → PUT → finalize. On a desktop browser `capture` falls back to a file picker, so the camera-only rule is best-effort there; the server's re-hash, geofence and clock-skew flags are what protect the evidence. The TWA has notifications off: chat reaches people by email (`api/ROUTES.md`, "Chat email notices").

## Phase 1 rules (no payment gateway)

- Two countries, set per society (`country`, `infra/regional-support.md`): India pays by **UPI**, the US by **Venmo, Zelle, Cash App or PayPal**, always straight to the lender. The platform never holds money and charges no fee. The lender confirms receipt.
- App copy is written in the India wording and passed through `loc()` (`web/src/lib/terms.ts`; the active country is set by `SessionProvider`), which turns it into US wording. Dates use `formatZoned(iso, society.timezone)` (`useZone()` in `web/src/lib/session.tsx`; the viewer's browser zone on platform-wide screens), never the deprecated `formatIST`. Currency and payout checks follow the society's country. Never hard-code `₹`, UPI or "society" on a screen.
- Deposit mode is a per-society setting. `declared`: no money moves, and an award becomes a recorded debt. `p2p`: the deposit is paid to the lender and refunded via UPI, with confirmations tracked.
- Phase 2 (UPI one-time-mandate block via Razorpay) needs an Indian entity. Keep `DepositProvider` as the seam and don't put gateway code in Phase 1.

## Invariants (don't weaken these)

- `booking.state` changes **only** through `transition()` (conditional update + `booking_events` row in one transaction).
- Double booking is prevented by the `bookings_no_overlap` EXCLUDE constraint, not by app code alone.
- Evidence is write-once: no route overwrites or deletes inspection media, and the server re-hashes every upload.
- Inspections come from each party's own account. One party can never submit for the other.
- A dispute arbiter can't be a party or live in a party's unit.
- 404 (not 403) for anything outside the caller's approved societies.

## Conventions copied from the org checklist (knowledge_base/launching-a-new-app.md)

- Migrations are idempotent and run at container start. Don't set `MIGRATION_DATABASE_URL`.
- R2 `S3Client` uses `requestChecksumCalculation: "WHEN_REQUIRED"`. Commit the `infra/r2-cors.json` CORS policy for the evidence bucket.
- `GET /metrics` uses the shared envelope, and `METRICS_TOKEN` is optional (503 when unset).
- `web/.env.production` is committed with the `NEXT_PUBLIC_*` values. Use `next build --webpack`. No `proxy.ts`/middleware.
- `robots.ts` + `sitemap.ts`; `noindex` on authed routes.
- Dockerfiles use `node:22-alpine`.

## New user alert

`POST /auth/signup` emails **"BorrowVault New user"** (email, phone, name, time UTC, user id) to `NEW_USER_ALERT_EMAIL` (default `3pandas@3pandalabs.com`; `off` disables) through the normal `sendMail` path (`api/src/lib/newUserAlert.ts`). Fire-and-forget: it never blocks or fails a signup. Only real self-serve sign-ups alert: not `db/seed.ts`, not a conflicting email. Any new user-creating path must decide explicitly whether to call it.

## Git flow

Never commit directly to `main`: branch → PR → merge, committing as `3pandalabs-admin` (the conditional gitconfig keys on the `3pandalabs` remote URL, so add the remote before the first commit). Stage files explicitly and never run `git add -A`.
