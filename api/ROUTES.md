# BorrowVault API — route contract (Phase 1)

This file is the contract between `api/`, `web/` and `app/`. Change it first and the code second.

- Base URL: `https://api.borrowvault.3pandalabs.com` (dev: `http://localhost:8080`).
- JSON everywhere. Errors use the shape `{ "error": string, "code"?: string }`.
- Auth: `Authorization: Bearer <accessToken>` (JWT, 15 min). Refresh tokens rotate (same scheme as RsvpVault).
- Money is **integer paise**, field names end in `Paise`. Times are ISO-8601 UTC strings.
- Status codes: 400 validation · 401 unauthenticated · 403 wrong party/role · 404 not found **or not in your society** (never leak existence) · 409 state conflict (`code: "TRANSITION_CONFLICT"`, `"OVERLAP"`, `"ALREADY_SUBMITTED"`, `"CONFLICT"`). Domain errors also carry `code: "VALIDATION"|"FORBIDDEN"|"NOT_FOUND"`; `error` is a human-readable message. 409 `code: "WINDOW_PASSED"` when accepting or confirming payment at/after `endsAt`. 503 `code: "UNAVAILABLE"` when the booking workflow service (Temporal) is down. 429 `{error: "rate_limited"}` on auth routes. Rate-limit buckets key on `CF-Connecting-IP` (else the socket IP); `X-Client-IP` is honoured **only** with a matching `X-Internal-Secret` header (= `INTERNAL_SHARED_SECRET`, sent by the web Worker on api-internal). Login is also limited per email (10 / 15 min) and globally.
- **Approved membership:** new actions (create booking, accept, payment claim/confirm, create/patch listing) need an **approved** membership in that society: 403 `FORBIDDEN` for a party whose membership is pending/revoked (listing writes: 404). In-flight obligations (return inspection, ack, disputes, refunds, awards, ratings) stay open to a revoked party.
- **Idempotent actions:** repeating a state-changing booking action you already performed (same actor, same action) returns 200 with the current `BookingDetail` instead of 409.
- Society scoping: every resident-facing read is filtered to societies where the caller has an **approved** membership.

Phase 1 has **no payment gateway**. Rental fees (and optional P2P deposits) are paid through UPI intent links straight to the lender's VPA, and the lender confirms receipt.

**Free listings.** A lender can offer any item or skill for free (`isFree: true`). A free listing stores no prices (all three are `null`) and every booking of it has `feePaise: 0`. It may still carry a refundable `depositPaise` (items only), handled exactly as for a paid listing under the society's deposit mode. When nothing has to move over UPI (fee 0, and the deposit is 0 or the society is in `declared` mode), **accepting skips the payment step**: the booking goes REQUESTED → ACCEPTED → DEPOSIT_HELD in one call (the second move is a system event, reason `no_payment_due`), `payment.confirmedAt` is set at once, and there is no `pay`/`confirm_payment` step and no 2 h payment timer. With fee 0 and a p2p deposit > 0 the payment step stays but covers only the deposit (`feePayment` is `null`, `depositPayment` is set). Clients show "Free" instead of a 0 amount.

## Bot protection (Cloudflare Turnstile)

Three public-write endpoints carry an optional Turnstile bot check (`api/src/lib/turnstile.ts`): `POST /auth/signup` (action `signup`), `POST /societies/:id/join` (action `join_society`), and `POST /admin-requests` (action `admin_request`, both `new_society` and `join_admin`). Each accepts an optional `turnstileToken` in its body. The check is **off** unless `TURNSTILE_SECRET` is set (like the mailer), so the app boots and the endpoints behave exactly as before until it's turned on. When enabled, the token must pass `siteverify` for that endpoint's action from a hostname in `TURNSTILE_HOSTNAMES`, else 403 `{error: "bot_check_failed", code: "FORBIDDEN"}`; a missing/invalid token or a siteverify error fails **closed**. The web embeds the widget only when `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is baked in. To turn it on: create a managed widget for `borrowvault.3pandalabs.com` (+ `localhost`), set the sitekey in `web/.env.production` and redeploy the web, and set `TURNSTILE_SECRET` on the API.

## Auth / profile

| Method | Path | Auth | Body → Response |
|---|---|---|---|
| POST | `/auth/signup` | – | `{email, password, displayName, phone}` → `{accessToken, refreshToken, user}`. `phone` is E.164 for a country we serve: `+91` Indian mobile (starts 6–9) or `+1` US/Canada number (clients build it from a dial-code picker). The new account starts **unverified** (`user.emailVerified: false`) and a verification link is emailed in the background (see "Email verification" below). |
| POST | `/auth/login` | – | `{email, password}` → same |
| POST | `/auth/refresh` | – | `{refreshToken}` → same |
| POST | `/auth/logout` | ✓ | `{refreshToken}` → 204 always; the session is deleted only if the token verifies and belongs to the caller |
| POST | `/auth/password-reset/request` | – | `{email}` → 204 **always** (no account enumeration). Emails a link to `https://borrowvault.3pandalabs.com/reset-password?token=…` (`WEB_ORIGIN`; the web page handles it, the app just opens that URL) (30 min, single use). Same work (hashing) for unknown emails; mail is sent in the background. |
| POST | `/auth/password-reset/confirm` | – | `{token, password}` → 204 (kills all sessions **and deletes all the user's push tokens**); 400 `invalid_or_expired_token` |
| POST | `/auth/verify-email` | – | `{token}` → 200 `{emailVerified: true}`. Marks the token's account verified. Idempotent: presenting an already-used token again (a second click) is 200 too and changes nothing. 400 `{error: "invalid_or_expired_token"}` for an unknown token, an unused token past its 24 h expiry, or one issued for an address the account no longer has. Rate limited: 20 / 15 min per client IP. |
| POST | `/auth/verify-email/resend` | ✓ | no body → **204**. Invalidates the caller's earlier unused links and emails a fresh one (24 h). 409 `{error: "email_already_verified", code: "CONFLICT"}` if the account is already verified. Rate limited: 3 / hour per user → 429 `{error: "rate_limited"}`. |
| GET | `/me` | ✓ | → `{user, memberships: Membership[]}` |
| PATCH | `/me` | ✓ | `{displayName?, phone?, upiVpa?, payRail?: "venmo"\|"zelle"\|"cashapp"\|"paypal"\|null, payHandle?: string\|null, chatPushEnabled?: boolean}` → `{user}`. `upiVpa` (the IN payout) is validated as `^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$`. `payRail`+`payHandle` are the US payout: they are set or cleared together (400 if one is given without the other), and `payHandle` must be valid for the rail (Venmo/Cash App/PayPal username, Zelle email or US phone; a leading `@`/`$` is stripped). A payout for the society's country is required before you can lend. `chatPushEnabled: false` stops chat push notifications to all your devices (default `true`). |
| POST | `/me/push-tokens` | ✓ | `{token, platform: "ios"\|"android"}` → **204**. Registers this device for push. `token` must be an Expo push token matching `^Expo(nent)?PushToken\[[^\]\s]{1,200}\]$` (else 400 `VALIDATION`). Upsert on `token`: re-registering refreshes `last_seen_at`, and a token already registered to another user is **moved** to the caller (one device = one signed-in account). The app calls it on every app start and sign-in. Rate limited: 20 / hour per user → 429 `{error: "rate_limited"}`. |
| DELETE | `/me/push-tokens` | ✓ | `{token}` (JSON body, 1–300 chars) → **204** always. Unregisters that token if it belongs to the caller (someone else's token is left alone, still 204). The app calls it on sign-out, **before** `POST /auth/logout`. Rate limited: 30 / hour per user. |

`user = {id, email, emailVerified: boolean, displayName, phone, upiVpa|null, payRail: "venmo"|"zelle"|"cashapp"|"paypal"|null, payHandle: string|null, isPlatformAdmin, chatPushEnabled: boolean, trust: {score, completed, disputesLost, axes}}`. `upiVpa` is the IN payout; `payRail`+`payHandle` the US one (dual-country §8).

### Email verification

A typo in the signup address (`name@gmail.coma`) would otherwise send every password reset and notice into the void, so new accounts confirm their address.

- Signup emails a link to `${WEB_ORIGIN}/verify-email?token=…` (the web page calls `POST /auth/verify-email`; the app just opens that URL). The token is random, stored **hashed** (sha256, `email_verification_tokens`), single use, valid **24 h**, and bound to the address it was sent to. The mail is fire-and-forget, so signup never fails because of it.
- An **unverified** user can sign in, browse, edit their profile and look around onboarding, but these return 403 `{error: "email_unverified", code: "FORBIDDEN"}` until they verify: `POST /societies/:id/join` (a membership request) and `POST /admin-requests` (registering a society or asking to become an admin). The check runs before any other validation.
- Accounts that existed before verification shipped were marked verified by the migration (`email_verified_at = now()`, only in the run that adds the column), so pilot users are unaffected.
- There is no change-email route. If one is added, it must clear `email_verified_at` and send a new link; tokens issued for the old address already stop working because they are bound to it.
- Clients show a "Verify your email" banner while `user.emailVerified` is false (with Resend), and refresh `GET /me` when the app returns to the foreground so it clears after verifying in the browser. Wrong address? Sign out and sign up again with the right one.

There is no sign-out-everywhere route. Account deletion is below.

### Account deletion (Google Play: in-app path + web URL `https://borrowvault.3pandalabs.com/delete-account`)

| Method | Path | Auth | Body → Response |
|---|---|---|---|
| GET | `/me/deletion` | ✓ | → `{canDelete: boolean, blockers: DeletionBlocker[]}`. A preflight so clients can show what to finish first. Same checks as the delete itself. |
| POST | `/me/delete` | ✓ | `{password}` → **204**. The current password confirms it: wrong → 403 `{error: "wrong_password", code: "FORBIDDEN"}`. 409 `{error: "account_has_open_obligations", code: "CONFLICT", blockers: DeletionBlocker[]}` while anything below is open. Rate limited: 5 / 15 min per user → 429 `{error: "rate_limited"}`. The client signs out afterwards (its refresh token is already dead). |

`DeletionBlocker = {kind: "live_booking"|"open_dispute"|"unpaid_award"|"refund_owed", bookingId, listingTitle, state}`:

- `live_booking`: a booking where you are lender or borrower in `REQUESTED ACCEPTED DEPOSIT_HELD HANDOVER_PENDING ACTIVE OVERDUE RETURN_PENDING`. Finish it, or cancel/decline it while that is still allowed.
- `open_dispute`: a booking in `DISPUTED`.
- `unpaid_award`: a dispute award recorded as a debt (`awardStatus` `debt_recorded` or `paid_claimed`) where you are the payer **or** the payee. Settle it first.
- `refund_owed`: a refund still due on a `COMPLETED`/`CANCELLED`/`RESOLVED` booking (`refundDuePaise > 0`, not confirmed), either side.

What deletion does, in **one transaction** (after re-checking the blockers under a row lock on the user):

- **Anonymise the user row** (kept, because bookings, disputes, ratings and chat messages reference it): `displayName` → `"Deleted user"`, `email` → a unique tombstone `deleted+<userId>@deleted.invalid`, `phone` → `""`, `upiVpa` → null, `payRail`/`payHandle` → null, password hash → an unusable value, `chatPushEnabled` → false, `isPlatformAdmin` → false, `deleted_at` → now.
- **Listings**: every listing not already `archived`/`removed` becomes `archived`; `photoKeys` are emptied and `videoKey` cleared on all of them.
- **Memberships**: every pending/approved membership becomes `revoked` (role `resident`, `admin_since` cleared), and `proof_key` is cleared on all of them.
- **Admin requests**: their own open requests are closed (`pending` → `withdrawn`, `nominated` → `declined`); nominations they made that are still open → `cancelled`. Document keys (`id_proof_key`, `residence_proof_key`, legacy keys) are cleared and `docs_purged_at` is set.
- **Deleted outright**: sessions (refresh tokens), password-reset tokens, push tokens, and every block row the user is on (either side).
- **Kept** (shared records with other residents, anonymised through the user row): bookings and their events, payments, inspections, disputes, ratings, conversations, messages (immutable: the sender just shows as "Deleted user"), and message/user/listing reports.
- **R2**: after the commit the server deletes the membership proof files, `admin-docs/` files and listing photos (best effort: the keys are already gone from the database, so nothing can serve them even if a delete fails). **Inspection evidence is kept** (write-once invariant, and the other party may still need it); it is linked only to the anonymised user row.

Afterwards: login with the old email → 401 `invalid_credentials` (no row has that email any more), refresh → 401, and the address can sign up again as a brand-new account. Access tokens already issued are refused at once by this API process (any authed route → 401 `{error: "account_deleted"}`) and expire within 15 minutes regardless. Nobody can block, report or start a new conversation or booking with a deleted account.

## Societies & membership

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/societies?q=` | – | Search live societies → `[{id, name, city, country: "IN"\|"US", tier: "pilot"\|"verified", full: boolean}]`. `full` = a pilot society at its member cap (see "Pilot societies"), so the join UI can say so before the user applies. `country` lets the join UI word itself (society/community) per result. |
| GET | `/societies/:id/towers` | – | → `[{id, name}]` (used to pick a tower + flat number at join time) |
| POST | `/societies/:id/join` | ✓ | `{inviteCode?, towerId, flatNo, occupancy: "owner"\|"tenant"\|"family", proofKey?}` → `Membership` (status `pending`). 403 `{error: "email_unverified", code: "FORBIDDEN"}` until the caller's email is verified (see "Email verification"). A valid invite code for the tower records `via: "invite"`. The unit is created if missing. 409 `{error: "society_full", code: "CONFLICT"}` when the society is a pilot at its member cap. 409 `CONFLICT` while the caller already has a pending or approved membership there (so a re-submit never queues, or notifies, twice). The society's admins are notified (see "Join request notice"). |
| GET | `/societies/:id/founding` | ✓ | → `{isFounder: boolean, tier: "pilot"\|"verified", community: string, memberCount: number, myListingCount: number, towerId: string\|null, inviteCode: string\|null}`. Feeds the web home **founding-member card**. 404 unless the caller has an **approved** membership in the live society. `isFounder` is `societies.created_by === caller` (cosmetic only — nothing gates on it). `memberCount` = approved memberships; `myListingCount` = the caller's active/paused listings here; `towerId` = the caller's own tower (null if unset); `inviteCode` = the newest unexpired invite code for that tower, or null (mint one with `POST /admin/societies/:id/invite-codes`). |
| POST | `/storage/presign` | ✓ | `{purpose: "proof"\|"listing_photo"\|"listing_video"\|"admin_doc", mime, bytes}` → `{key, uploadUrl}` (proof ≤10 MB pdf/jpeg/png; listing photo ≤8 MB jpeg/png/webp; listing video ≤80 MB mp4/quicktime, key under `listings/`; admin_doc ≤10 MB pdf/jpeg/png, key under `admin-docs/`). PUT the file to `uploadUrl` with exactly that `Content-Type` and `Content-Length` (URL valid 5 min). Every presign returns a fresh key; no route overwrites or deletes an upload. |
| GET | `/storage/url?key=` | ✓ | → `{url}` (presigned GET, 10 min; only the uploader, society admins of a related membership, or booking parties). `admin_doc` keys: **only the uploader and platform admins** (society admins get 404 like everyone else). |

`Membership = {id, societyId, societyName, societyTier: "pilot"|"verified", country: "IN"|"US", timezone: string, towerName, flatNo, role: "resident"|"society_admin", status: "pending"|"approved"|"rejected"|"revoked", occupancy, createdAt}`. `country`+`timezone` (resolved IANA zone) are the membership's society's, so clients word copy and show dates per that society.

### Join request notice

Every successful `POST /societies/:id/join` (a new request, or a re-application after a rejection/revocation) notifies **every approved `society_admin` of that society**, except the requester. Platform admins are not notified (they aren't asked to review residents). Best effort and **fire-and-forget**: it runs after the response and never delays or fails the join (still 201). Deleted accounts are skipped. A pending request can't be re-submitted (409 above), so there is no duplicate notice; a re-application only follows an admin's own decision. Only the requester's display name and tower/flat go out: no email, phone, occupancy or proof document.

- **Email** (one per admin), subject `<requester displayName> asked to join <society name>`, HTML and text parts. It names the requester, their tower and flat and the society, and asks the admin to check the proof and approve or decline. A button (HTML) and the raw URL (both parts) link to `<WEB_ORIGIN>/admin/<societyId>` (the Members tab with the pending filter is the default there).
- **Push** to every app device each admin has registered. `chatPushEnabled` doesn't apply (it only covers chat). Payload: `{title: "New join request", body: "<requester> (<tower>-<flat>) asked to join <society>. Tap to review.", data: {type: "join_request", societyId, membershipId}, sound: "default", channelId: "default"}`. Tapping it opens the app's join-requests screen (`/admin/join-requests`).
- **In the clients**: the pending count is the length of `GET /admin/societies/:id/memberships?status=pending`, summed over the societies the user admins (no new endpoint). The app adds it to the green Profile tab count (next to co-admin nominations) and shows a banner on the profile screen ("N residents waiting for approval") that opens the join-requests screen, where admins approve or decline with an optional note. The web shows it as a count badge on the "Society admin" header link. Both poll lightly (every 2 min while in the foreground) and refresh after a review; the app also refreshes when a join-request push arrives.

### Society admin (role `society_admin` in that society; platform admins too)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/societies/:id/memberships?status=pending` | → `[Membership & {user:{id,displayName,email,phone}, proofKey|null}]` |
| POST | `/admin/memberships/:id/approve` · `/reject` | `{note?}` → `Membership`. Approve: 409 `{error: "society_full", code: "CONFLICT"}` when a pilot society already has 50 approved memberships (admins included). |
| POST | `/admin/memberships/:id/revoke` | → `Membership`. Also archives that person's `active`/`paused` listings in this society (same transaction); bookings already in flight carry on. Platform-admin immediate path (the UI uses `/remove`). |
| POST | `/admin/memberships/:id/remove` | `{reason?}`. Remove an approved **resident** (403 `admin_membership_platform_only` for an admin — admins are removed only via the platform flow). **Immediate** when the caller is a platform admin or the community's **only** admin → `{removed: true, membership}` (same revoke+archive as above). Otherwise **needs co-admin approval** → creates a pending `RemovalRequest`, emails+notifies the other admins, and returns `{removed: false, pending: true, removalRequest}`. 409 if a removal is already pending for that member. |
| POST | `/admin/removal-requests/:id/approve` · `/reject` · `/cancel` | → `RemovalRequest`. **approve**: any society admin **other than** the initiator; executes the removal (revoke+archive) and notifies the member + initiator. **reject**: any other admin declines; the member stays. **cancel**: the initiator withdraws it. 409 if not `pending`. |
| GET | `/admin/societies/:id/removal-requests` | → `RemovalRequest[]` (pending only, newest first). `RemovalRequest = {id, societyId, targetMembershipId, targetName, initiatorId, initiatorName, reason: string\|null, status: "pending"\|"approved"\|"rejected"\|"cancelled", createdAt}`. |
| GET | `/admin/societies/:id/admins` | → `SocietyAdmin[]` (read-only; same shape as the platform list) |
| POST | `/admin/societies/:id/towers` | `{name}` → tower |
| GET | `/admin/societies/:id` | → `Society` (for the settings form) |
| POST | `/admin/societies/:id/invite-codes` | `{towerId}` → `{code, expiresAt}` (8 chars, 30 days) |
| GET | `/admin/societies/:id/invite-codes` | → `[{code, towerId, towerName, expiresAt, usedCount}]` (newest first) |
| PATCH | `/admin/societies/:id` | `{centerLat?, centerLng?, radiusM?, settings?}` (`settings.depositMode: "declared"\|"p2p"`) |
| POST | `/admin/societies/:id/nominations` | `{membershipId, committeeRole? (2–60, default "Co-admin")}` → 201 `AdminRequest` (kind `nominate_admin`, status `nominated`). See "Co-admin nominations". |
| GET | `/admin/societies/:id/nominations` | → `AdminRequest[]`: this society's `nominate_admin` requests, all statuses, newest first, max 100. Runs the auto-approve check first. |
| GET | `/admin/societies/:id/disputes?status=open\|resolved` | → `[Dispute & {booking: Booking}]` (`open` = any unresolved status; any exact `Dispute.status` value also works; `booking.myRole` is `"admin"`) |

Society admins can't make anyone an admin directly (only an approved admin request or co-admin nomination does, see "Admin requests"), and can't remove one: `POST /admin/memberships/:id/reject` and `/revoke` answer 403 `{error: "admin_membership_platform_only", code: "FORBIDDEN"}` when the target membership has role `society_admin`, unless the caller is a platform admin. A society admin also still can't review their own membership.

`Society = {id, name, city, centerLat, centerLng, radiusM, country: "IN"|"US", timezone: string, settings: {depositMode: "declared"|"p2p"}, status, tier: "pilot"|"verified", verifiedAt: string|null, memberCount: number, createdAt}`. `memberCount` = approved memberships, admins included. `country` (default `IN` for pre-dual-country rows) drives currency, payment rail, phone dial code and user-facing terminology; `timezone` is the society's IANA zone, already resolved to the country default (`Asia/Kolkata` / `America/New_York`) when unset on the row. See `infra/regional-support.md`.

### Pilot societies

A society approved through a self-serve `new_society` request starts as a **pilot** (`tier: "pilot"`). It stays a pilot until a platform admin marks it verified (`POST /platform/societies/:id/verify`). There is no deadline and no automatic pause. Societies that existed before tiers, and societies created directly by platform staff, are `verified`.

While `tier = "pilot"`:

- **Members:** at most **50** approved memberships, admins included. Approving the 51st (`POST /admin/memberships/:id/approve`) → 409 `{error: "society_full", code: "CONFLICT"}`; joining a full pilot (`POST /societies/:id/join`) → the same 409. The check runs under a row lock on the society, so two concurrent approvals can't both take the last place. A co-admin nomination doesn't add a member (the nominee is already one).
- **Listing values:** `depositPaise` and `replacementValuePaise` are capped by the society's country — **₹5,000 (500000 paise)** for IN, **$2,000 (200000 cents)** for US (`RegionConfig.pilotMaxValueMinor`) — on `POST /listings` and `PATCH /listings/:id` → 400 `{error: "pilot_value_cap", code: "VALIDATION"}`. PATCH checks the cap only when it sets either value, so pausing or archiving always works.
- **Disputes:** society admins can't rule. `POST /bookings/:id/disputes/ruling` by a society admin → 403 `{error: "pilot_platform_rules", code: "FORBIDDEN"}`. Platform admins rule instead, under the same arbiter rule (not a party, not living in a party's unit). Platform admins are emailed when the dispute is raised (society admins are not asked to rule), and the usual 72 h escalation still runs.

Verifying lifts all three limits straight away; in-flight disputes can then be ruled by society admins too.

### Platform admin (`users.is_platform_admin`)

Every `/platform/*` route answers 403 `{error: "platform_admin_required", code: "FORBIDDEN"}` to anyone who isn't a platform admin.

| Method | Path | Notes |
|---|---|---|
| POST | `/platform/societies` | `{name, city, centerLat, centerLng, radiusM, adminUserEmail, country?: "IN"\|"US" (default "IN"), timezone?}` → `Society` (status `live`, tier `verified`: staff did the checks themselves); makes that (already signed-up) user an approved `society_admin` (no unit). 400 if no such user. Direct creation for platform staff only; **the normal path is a self-serve `new_society` admin request** (below). |
| GET | `/platform/societies` | → `Society[]` (all statuses), newest first. `createdAt` (age) and `memberCount` help decide when to verify a pilot. |
| POST | `/platform/societies/:id/verify` | no body → `Society` (tier `verified`, `verifiedAt` set). Lifts the pilot limits. 404 unknown society; 409 `{error: "already_verified", code: "CONFLICT"}`. The society's admins are emailed (best effort). |
| GET | `/platform/admin-requests?status=pending\|approved\|rejected\|withdrawn\|nominated\|declined\|cancelled` | default `pending` → `PlatformAdminRequest[]`. `pending` is oldest first (a review queue; it includes nominations the nominee has accepted); other statuses newest first. Max 200. Runs the nomination auto-approve check first. |
| GET | `/platform/admin-requests/:id/duplicates` | → `SocietyMatch[]` (same shape and matcher as the request-time soft block above, excluding this request). `[]` for non-`new_society` kinds. Lets the reviewer spot that the proposed society already exists before approving. 404 unknown id. |
| POST | `/platform/admin-requests/:id/approve` | `{note?: string (≤1000), centerLat?, centerLng?, radiusM? (int 50–5000)}` → `PlatformAdminRequest` (status `approved`). The geofence overrides apply to `new_society` only (ignored for other kinds); without them the requester's proposed values are used. One transaction: **new_society** creates the society (status `live`, **tier `pilot`**, default settings = `declared` deposits), the tower `towerName`, the unit `flatNo` (uppercased), and an approved `society_admin` membership for the requester on that unit (so the admin is also a resident of their flat; occupancy as requested); `societyId` is then set on the request. **join_admin** and **nominate_admin** flip the requester's membership role to `society_admin` (same code path); 409 `{error: "membership_not_active", code: "CONFLICT"}` if that membership is no longer approved. **nominate_admin** also re-checks the nominator: 409 `{error: "nominator_not_admin", code: "CONFLICT"}` if they are no longer an approved admin there. 409 `{error: "not_pending", code: "CONFLICT"}` if the request isn't pending (e.g. withdrawn or reviewed concurrently). 404 unknown id. The requester is emailed (best effort). |
| POST | `/platform/admin-requests/:id/reject` | `{note: string (5–1000), required}` → `PlatformAdminRequest` (status `rejected`). 409 `not_pending`. The requester is emailed the note (best effort); for a nomination, the nominator too. |
| GET | `/platform/societies/:id/admins` | → `SocietyAdmin[]` (404 unknown society). |
| POST | `/platform/societies/:id/admins/:membershipId/revoke-admin` | `{note: string (5–1000), required}` → `SocietyAdmin[]` (the society's remaining admins). Demotes that membership to `resident`; it stays `approved`. 404 if the membership isn't in that society; 409 `{error: "not_admin", code: "CONFLICT"}` if it isn't an approved `society_admin`. Allowed even if it leaves the society with 0 admins: disputes then have no society arbiter, and they escalate to the platform after 72 h exactly as today (platform admins can always rule). The note is stored as the membership's review note and emailed to the person (best effort). |

`SocietyAdmin = {membershipId, user: {id, displayName, email, phone}, towerName: string|null, flatNo: string|null, since}`. `since` = when they became admin (ISO). Sorted oldest admin first. `towerName`/`flatNo` are null for admins created by direct `POST /platform/societies`.

## Admin requests (becoming a society admin)

Nobody becomes a `society_admin` without a request that carries **their own ID proof**. There is no exception: every path below needs an `idProofKey`. Three kinds:

- `new_society`: "register my society on BorrowVault and make me its admin". Any signed-in user. A platform admin approves it, and the society starts as a **pilot** (see "Pilot societies").
- `join_admin`: "make me an (additional) admin of a society I already live in". Needs an **approved** membership in that society. A platform admin approves it.
- `nominate_admin`: an existing society admin nominates a resident as co-admin; the nominee accepts by uploading their ID proof. Approved automatically 48 h later unless a platform admin rejects it first (see "Co-admin nominations").

Documents are uploaded first with `POST /storage/presign {purpose: "admin_doc"}` (pdf/jpeg/png, ≤10 MB), then their keys go in `docs`. Every key must be **the caller's own** `admin_doc` upload and the keys must be distinct (400 `VALIDATION` otherwise). Only the uploader and platform admins can ever open them.

| Doc | `new_society` | `join_admin` | `nominate_admin` (on accept) | What it is (UI guidance) |
|---|---|---|---|---|
| `idProofKey` | required | required | required | The person's own ID proof. Advise a **masked** Aadhaar (only the last 4 digits visible), PAN, passport or driving licence |
| `residenceProofKey` | required | not accepted (400) | not accepted (400) | Proof that the requester lives in the society: maintenance bill, rent agreement, allotment letter or electricity bill, showing the flat |

No RWA certificate or authorisation letter is asked for or accepted (400 if sent). Requests made before this change may still carry `rwaRegistrationKey`/`authorizationKey`; they are shown read-only.

| Method | Path | Auth | Body → Response |
|---|---|---|---|
| POST | `/admin-requests` | ✓ | Body is discriminated on `kind` (`new_society` or `join_admin`; nominations are created with `POST /admin/societies/:id/nominations`) → 201 `AdminRequest` (status `pending`). 403 `{error: "email_unverified", code: "FORBIDDEN"}` until the caller's email is verified. Rate limited: 10 per hour per client IP (429 `{error: "rate_limited"}`). The platform admins are emailed (best effort). |
| GET | `/admin-requests/mine` | ✓ | → `AdminRequest[]`, newest first (all statuses), including nominations **of** the caller. Runs the nomination auto-approve check first. |
| POST | `/admin-requests/:id/withdraw` | ✓ | no body → `AdminRequest` (status `withdrawn`). Own requests only (404 otherwise); 409 `{error: "not_pending", code: "CONFLICT"}` if it isn't pending. A nominee who has accepted can withdraw this way too. |
| POST | `/admin-requests/:id/accept` | nominee | `{idProofKey, statement? (≤1000)}` → `AdminRequest` (status `pending`, `nomineeAcceptedAt` set, `autoApproveAt` = +48 h). 404 unless the caller is the nominee. 409 `{error: "not_nominated", code: "CONFLICT"}` unless the status is `nominated`. 409 `membership_not_active` if the nominee's membership is no longer approved. 400 if `idProofKey` isn't the caller's own `admin_doc` upload. Platform admins and the nominator are emailed (best effort). |
| POST | `/admin-requests/:id/decline` | nominee | no body → `AdminRequest` (status `declined`). 404 unless the caller is the nominee; 409 `not_nominated` unless the status is `nominated`. The nominator is emailed (best effort). |
| POST | `/admin-requests/:id/cancel` | nominator | no body → `AdminRequest` (status `cancelled`). Allowed while `nominated` or `pending`. 404 unless the caller is the nominator; 409 `not_pending` otherwise. The nominee is emailed (best effort). |

`new_society` body:

```
{kind: "new_society", societyName (2–120), country?: "IN"|"US" (default "IN"), state (2–60), postalCode (ZIP/PIN, 3–12), city (2–80), address (5–500),
 centerLat (-90..90), centerLng (-180..180), radiusM (int 50–5000),
 towerName (1–60), flatNo (1–20), occupancy: "owner"|"tenant"|"family",
 committeeRole (2–60, e.g. "Resident", "Secretary", "Committee member"), statement? (≤1000),
 confirmDuplicate?: boolean,
 docs: {idProofKey, residenceProofKey}}
```

409 `{error: "request_pending", code: "CONFLICT"}` if the caller already has a pending `new_society` request (one at a time per user).

**Duplicate-society soft block.** Before inserting, the server looks for an existing live society or another resident's pending `new_society` request that looks like the same community: the same name (normalised — case/accents/punctuation/whitespace folded) in the same city or postcode, or a centre within 400 m of the proposed one. If any are found it returns 409 `{error: "duplicate_society", code: "CONFLICT", matches: SocietyMatch[]}` instead of creating the request. The caller resubmits with `confirmDuplicate: true` to register anyway (two genuinely different societies can share a name). `SocietyMatch`: `{source: "society"|"pending_request", id, name, city, postalCode, distanceM: number|null, reason: "name"|"location"|"name_and_location", societyId?, tier?, memberCount?}` (the last three on `source: "society"` only), closest first, max 10. Advisory only — not a DB constraint; a platform admin still reviews every request (see `GET /platform/admin-requests/:id/duplicates`).

`join_admin` body:

```
{kind: "join_admin", societyId (uuid), committeeRole (2–60), statement? (≤1000),
 docs: {idProofKey}}
```

404 if the caller has no **approved** membership in that society (pending/revoked/none look the same: no existence leak). 409 `{error: "already_admin", code: "CONFLICT"}` if they're already its `society_admin`. 409 `{error: "request_pending", code: "CONFLICT"}` if they already have a pending `join_admin` request, or an open (`nominated`/`pending`) nomination, for that society.

String fields are trimmed. Withdrawn, rejected, declined or cancelled requests don't block a new one.

### Co-admin nominations

1. A society admin calls `POST /admin/societies/:id/nominations {membershipId}`. The caller needs an **approved `society_admin` membership** in that society (a platform admin without one gets 403 `society_admin_required`; a non-member gets 404). The target must be an approved membership of the same society:
   - 404 if `membershipId` isn't a membership of that society.
   - 400 `{error: "cannot_nominate_self", code: "VALIDATION"}` for your own membership.
   - 409 `{error: "nominee_not_approved", code: "CONFLICT"}` if it isn't approved.
   - 409 `already_admin` if it's already a `society_admin`.
   - 409 `request_pending` if that person already has an open nomination or a pending `join_admin` request for the society.

   The request is created with `requesterId` = the nominee, `nominatedBy` = the caller, status `nominated`. The nominee is told three ways. The email and push are best effort and fire-and-forget, so they never fail the 201:
   - **Email** with the subject `<nominator displayName> nominated you as a co-admin of <society name>`, in HTML and text parts. It names the nominator and the society and says in one line what a co-admin does (approves residents, issues invite codes, settles disputes). It says what to do next: accept by uploading their own ID proof, or decline. A button (HTML) and the raw URL (both parts) link to `<WEB_ORIGIN>/admin-requests`. It also says the nomination is approved automatically 48 h after accepting unless BorrowVault rejects it first.
   - **Push** to every app device the nominee has registered. `chatPushEnabled` doesn't apply, since it only covers chat. Payload: `{title: "You've been nominated as a co-admin", body: "<nominator> nominated you as a co-admin of <society>. Tap to review.", data: {type: "admin_nomination", requestId}, sound: "default", channelId: "default"}`. Tapping it opens the app's admin-requests screen.
   - **In the clients**: while `GET /admin-requests/mine` holds a row with `kind: "nominate_admin"` and `status: "nominated"` (rows in `/mine` always have the caller as requester, i.e. nominee), web and app show a green dot on Profile and a green banner on the profile screen ("<nominator> nominated you as a co-admin of <society>", with Review nomination). They also show a green count on "My admin requests" and put that nomination first on the admin-requests page in a highlighted card with Accept/Decline. There is no new endpoint, because `nominatedBy.displayName` and `societyName` are already in `AdminRequest`.
2. The nominee accepts (`/accept`: ID proof required, statement optional) or declines (`/decline`). Accepting moves it to `pending` and sets `autoApproveAt` = acceptance + **48 h**. No authorisation letter: the nominating admin's vouching replaces it.
3. While `pending`, a platform admin can approve early or reject (the usual `/platform/admin-requests/:id/approve|reject`). The nominator can cancel until it is approved.
4. At `autoApproveAt`, if it is still `pending`, it is **approved automatically**. Approval (manual or automatic) is idempotent and re-validates in one transaction: the request is still `pending`, the nominee still has an approved membership, and the nominator is still an approved admin of that society. Then the nominee's membership role becomes `society_admin`, exactly as for `join_admin`. If the automatic check finds the nominee or the nominator no longer eligible, the request is closed as `rejected` with a system `reviewNote` (`reviewedBy` null) and nobody is promoted.

**Timer.** The worker process (`borrowvault-worker`) sweeps due nominations every 5 minutes. As a backstop, every read that shows nominations or roles (`GET /admin-requests/mine`, `GET /platform/admin-requests`, `GET /admin/societies/:id/nominations`, `GET /admin/societies/:id/admins`, `GET /me`) runs the same idempotent check first, so a missed sweep is never a correctness problem.

```
AdminRequest = {
  id, kind: "new_society"|"join_admin"|"nominate_admin",
  status: "nominated"|"pending"|"approved"|"rejected"|"withdrawn"|"declined"|"cancelled",
  requesterId,                 // nominate_admin: the nominee
  societyId: string|null,      // join_admin / nominate_admin: always set. new_society: null until approved, then the new society's id
  societyName: string,         // the existing society's name, or the proposed name (new_society)
  proposedSociety: {name, country: "IN"|"US", state, postalCode, city, address, centerLat, centerLng, radiusM, towerName, flatNo,
                    occupancy: "owner"|"tenant"|"family"} | null,   // new_society only, as submitted (approval overrides aren't reflected here)
  committeeRole, statement: string|null,
  docs: {idProofKey: string|null,          // null only on a nomination the nominee hasn't accepted
         residenceProofKey: string|null,   // new_society (null on requests made before it existed)
         rwaRegistrationKey: string|null, authorizationKey: string|null},   // legacy, read-only
  nominatedBy: {id, displayName} | null,   // nominate_admin only
  nomineeAcceptedAt: string|null, autoApproveAt: string|null,   // nominate_admin only
  reviewNote: string|null, reviewedAt: string|null,
  createdAt, updatedAt
}

PlatformAdminRequest = AdminRequest & {
  requester: {id, displayName, email, phone},
  society: {id, name, city, tier, memberCount} | null,   // the existing society (join_admin, nominate_admin, or new_society once approved)
  resultingTier: "pilot" | null,                        // new_society: the tier approval creates. Other kinds: null
  docUrls: {idProof?: string, residenceProof?: string, rwaRegistration?: string, authorization?: string}   // presigned GETs (10 min) for the docs present
}
```

The requester can open their own documents with `GET /storage/url?key=` (keys are in `docs`).

## Listings

| Method | Path | Notes |
|---|---|---|
| GET | `/listings?societyId=&kind=&category=&q=&free=1&ownerId=me` | approved members of that society only → `ListingSummary[]` (status `active`). `free=1` = only free listings. No `societyId` = all my approved societies. Browse **leaves out** listings whose owner no longer has an approved membership in that listing's society (pending/revoked/rejected, or a deleted account), and listings of anyone the caller has blocked or who has blocked the caller. `ownerId=me` = my own listings across societies, **any status**. |
| GET | `/listings/:id` | → `Listing`. Owner always; others must be approved members of its society, and get 404 when the listing is `archived` or `removed`, its owner has no approved membership in that society, or either of you has blocked the other. |
| POST | `/listings` | `{societyId, kind: "item"\|"skill", category, title, description, isFree?: boolean (default false), hourlyPaise?, dailyPaise?, weekendPaise?, depositPaise, replacementValuePaise?, checklistTemplate: ChecklistItem[], requiredPhotoSlots: string[], photoKeys: string[], videoKey?: string|null}` → 201 `Listing`. At least one price is required unless `isFree`; with `isFree: true` any prices sent are **ignored** (stored as `null`). `category` must be a `/categories` key whose `kind` matches. For items, `requiredPhotoSlots` needs ≥1 slot. For skills the server **forces** deposit 0 and empty checklist/slots. `photoKeys` must be your own `listing_photo` uploads; `videoKey`, if set, must be your own `listing_video` upload (an optional short demo clip, allowed for items and skills). Requires a payout for the society's country on the profile — `upiVpa` (IN) or `payRail`+`payHandle` (US) — 400 otherwise, except for a free listing with `depositPaise` 0. In a pilot society `depositPaise` and `replacementValuePaise` must be ≤ the country cap — 500000 (IN) or 200000 (US) — (400 `pilot_value_cap`). |
| PATCH | `/listings/:id` | owner only (403 for other members); same fields (all optional; `isFree: true` clears the prices, `isFree: false` needs at least one price in the merged listing) + `status: "active"\|"paused"\|"archived"` → `Listing`. Existing bookings keep their frozen snapshots. Pilot value cap as for POST, checked when the patch sets `depositPaise` or `replacementValuePaise`. A listing an admin removed can't be edited or re-activated: 409 `{error: "listing_removed", code: "CONFLICT"}`. |
| POST | `/listings/:id/report` | `{reason: "prohibited_item"\|"misleading"\|"offensive"\|"scam"\|"other", details?: string (trimmed, ≤1000)}` → **201** `{id, status: "open", createdAt}`. Anyone who can see the listing (404 otherwise). 403 `{error: "cannot_report_own_listing", code: "FORBIDDEN"}` for the owner. 409 `{error: "already_reported", code: "CONFLICT"}` while your earlier report on it is still open. Goes to the society's admins (emailed, best effort, link `/admin/<societyId>/reports`). Rate limited: 20 / hour per user. |
| GET | `/listings/:id/availability?from=&to=` | → `[{startsAt, endsAt}]` busy ranges (default window: now → +90 days) |
| GET | `/categories` | public → presets `[{key, label, kind, checklistTemplate, requiredPhotoSlots}]`: items `power_tools camera camping baby party kitchen sports garden cleaning moving_ladders games_books fitness`, skills `baking tutoring pet_sitting home_assembly music_lessons tech_help cooking_lessons`. POST/PATCH `/listings` (and POST `/wanted`) return 400 `prohibited_item` when the title or description contains a prohibited term (firearms, explosives, vehicles, medicines, alcohol, tobacco, ID documents): a coarse keyword screen, reports and takedown remain the real control |

`ChecklistItem = {id, label, type: "bool"|"percent"|"choice"|"count"|"text", options?: string[]}` (`id` matches `^[a-z0-9_]{1,40}$`; `choice` needs ≥2 options)

`ListingSummary = {id, societyId, country: "IN"|"US", timezone: string, kind, category, title, isFree, hourlyPaise, dailyPaise, weekendPaise, depositPaise, status: "active"|"paused"|"archived"|"removed", coverUrl: string|null, hasVideo: boolean, owner: PartyInfo}`. `timezone` is the society's resolved IANA zone (defaults to the country's — `Asia/Kolkata`/`America/New_York`); the web picks and shows booking times in it. `country` is the listing's society country; clients render the `*Paise` amounts in that currency (₹ for IN, $ for US — amounts are integer minor units either way).

`Listing = ListingSummary & {description, replacementValuePaise, checklistTemplate, requiredPhotoSlots, photoKeys, photoUrls, videoKey: string|null, videoUrl: string|null, removal: {note, removedAt} | null, createdAt, updatedAt}`. `removal` is set only when `status` is `removed` (only the owner can see a removed listing). `coverUrl`/`photoUrls`/`videoUrl` are presigned GETs (10 min), `photoUrls` in the same order as `photoKeys`. Listing photos are shown through these URLs, not through `/storage/url`.

### Admin takedown (status `removed`)

A society admin of the listing's society, or a platform admin, can take a listing down. It gets its own status, `removed` (not `archived` + a flag), so every "not archived" check treats it the same way: browse, detail, new conversations and new bookings all handle `removed` exactly like `archived`, and the owner can't flip it back (PATCH → 409 `listing_removed`). The owner still sees it in `ownerId=me` and on `GET /listings/:id`, with `removal.note`. **Live bookings on it continue**: they keep their frozen snapshots and every in-flight action works. Only *new* bookings, accepting a still-`REQUESTED` one, and new conversations are refused, as for an archived listing. The owner is emailed (best effort).

| Method | Path | Notes |
|---|---|---|
| POST | `/admin/listings/:id/remove` | `{note: string (trimmed, 5–1000)}` → `Listing` (status `removed`). 404 for non-members of the listing's society, 403 `society_admin_required` for a resident. Repeating it on a removed listing returns it unchanged (200). Every open report on the listing becomes `actioned`. |

`PartyInfo` on a listing owner also carries `lentCount` (their bookings that ended COMPLETED or RESOLVED) and `neighboursHelped` (distinct borrowers among them). Counts only, no amounts.

## Wanted requests

A resident asks the society for an item or skill; neighbours offer, optionally pointing at one of their listings. No payment logic: an offer leads to the normal listing/booking flow.

| Method | Path | Notes |
|---|---|---|
| GET | `/wanted?societyId=&kind=&category=&status=open&mine=1` | approved members only (404 outside). Hides requests by anyone blocked either way. Default `status=open`. Returns `Wanted[]` |
| GET | `/wanted/:id` | approved member of its society, not blocked with the requester (404 otherwise). Returns `Wanted & {offers}`; the requester sees all offers, others only their own. |
| POST | `/wanted` | `{societyId, kind, category, title (3-120), description? (<=2000), neededFrom?, neededUntil?}` returns 201 `Wanted`. 400 on unknown category, kind/category mismatch, `neededUntil` before `neededFrom`, `prohibited_item`. Emails residents with an active listing in that category (best effort). Rate limited 10/hour. |
| PATCH | `/wanted/:id` | requester only (403): `{status: "open"\|"fulfilled"\|"closed"}` |
| POST | `/wanted/:id/offer` | `{listingId?, message? (<=500)}` returns 201. 400 on own request or a listingId that is not your active listing in that society; 409 `request_not_open`, 409 `already_offered` (one offer per owner). Emails the requester. |

`Wanted = {id, societyId, kind, category, title, description, neededFrom, neededUntil, status, requester: {id, displayName, towerName, flatNo}, offerCount, iOffered, createdAt, updatedAt}`. Account deletion deletes the user's offers and saved alerts and closes their requests (title and description blanked).

## Rewards (points)

A points ledger that rewards the behaviour a lending community runs on. Not money and never spendable — a motivation + reputation signal. Points are awarded idempotently (once per action) and never deducted. Earned: listing something (+10), lending a completed rental (+25, lender), borrowing one (+10, borrower), earning a 5-star rating (+15, ratee). The `users.points` total is denormalised from `point_events`.

| Method | Path | Notes |
|---|---|---|
| GET | `/points/me` | ✓ → `{total, breakdown: {listing_created, lent, borrowed, five_star}, recent: [{reason, points, societyId: string\|null, refType: string\|null, createdAt}]}` (recent = last 20, newest first) |
| GET | `/points/leaderboard?societyId=&limit=20` | approved member of that society (404 outside). `limit` 1–50 (default 20). → `{entries: [{rank, userId, displayName, towerName, flatNo, points, isMe}], me: {points, rank: number\|null}}`. `entries` are the top earners **in that society** by points earned there; `me.rank` is null when the caller has earned nothing there yet. |

`reason ∈ {listing_created, lent, borrowed, five_star}`. Points are earned per society (the leaderboard sums only that society's `point_events`); the `/points/me` total is across every society.

## Listing alerts

| Method | Path | Notes |
|---|---|---|
| GET | `/listing-alerts` | my alerts |
| POST | `/listing-alerts` | `{societyId, category?, q? (2-60), kind?}` (at least one filter) returns 201. Approved members only. 409 `alert_limit_reached` at 10 per user. |
| DELETE | `/listing-alerts/:id` | own only, 404 otherwise; 204 |

On `POST /listings`, residents of that society whose alert matches (category, kind, case-insensitive substring of title or description) get an email (best effort). Never the owner, never a blocked pair, only still-approved members.

## Invite landing

`GET /societies/invite/:code` (public) returns `{societyId, name, city, country, towerId, towers: [{id, name}]}` for a valid, unexpired code of a live society; 404 otherwise. No resident data. The web page `/join/<code>` uses it.

## Users: blocking and reporting

**Who counts as related.** You can block or report a user only if you share a society with them (both of you have an **approved** membership in it) **or** you have a conversation or a booking with them. Anyone else, unknown ids and deleted accounts → 404. Your own id → 400 `{error: "cannot_block_self"|"cannot_report_self", code: "VALIDATION"}`.

| Method | Path | Auth | Body → Response |
|---|---|---|---|
| POST | `/users/:id/block` | ✓ | no body → **201** `BlockedUser` (200 with the existing one if you had already blocked them). Rate limited: 30 / hour per user. |
| DELETE | `/users/:id/block` | ✓ | → **204** always (also when there was no block). |
| GET | `/me/blocks` | ✓ | → `BlockedUser[]` (the people **you** blocked), newest first. Who blocked you is never shown. |
| POST | `/users/:id/report` | ✓ | `{reason: "harassment"\|"spam"\|"scam"\|"inappropriate"\|"other", details?: string (trimmed, ≤1000)}` → **201** `{id, status: "open", createdAt}`. 409 `{error: "already_reported", code: "CONFLICT"}` while your earlier report on them is still open. Rate limited: 20 / hour per user. The report is filed under one society you share (a society where you both have approved memberships first, else the society of your newest conversation or booking with them). That society's admins **and** the platform admins are emailed (best effort, no content; link `/admin/<societyId>/reports`). |

`BlockedUser = {user: {id, displayName}, createdAt}`

**What a block does (either direction: A blocked B, or B blocked A).**

- **Chat**: in any conversation between them, `canSend` is false for both, and `POST /conversations/:id/messages` → 403 `{error: "blocked", code: "FORBIDDEN"}`. Both can still read it. `Conversation.blockedByMe` tells the client whether to offer Unblock.
- **New conversations**: `POST /conversations` and `POST /bookings/:id/conversation` → 403 `{error: "blocked", code: "FORBIDDEN"}` when no conversation exists yet (an existing one is still returned, read-only).
- **New bookings**: `POST /bookings` → 403 `{error: "blocked", code: "FORBIDDEN"}`.
- **Browse**: neither sees the other's listings in `GET /listings`, and `GET /listings/:id` → 404.
- **Existing bookings continue.** Money and obligations are involved, so every action on a booking that already exists (accept, pay, inspect, return, dispute, refund, award, rating) works as before. The two coordinate through the booking screens; if that breaks down, the dispute flow and the society admins are the way out.

### Reports review (society admin; platform admins too)

Message reports (under Chat), user reports and listing reports share one "Reports" page in the society console (`/admin/<societyId>/reports`). The arbiter rule applies: reports where the caller is the reporter, the reported user or the listing owner, or lives in either side's unit, are **left out** (and 404 on the action routes).

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/societies/:id/user-reports?status=open\|closed` | default `open` → `UserReport[]`, newest first, max 100. `closed` = `reviewed` + `dismissed`. 404 non-member, 403 `society_admin_required` for a resident. |
| POST | `/admin/user-reports/:id/review` | `{decision: "reviewed"\|"dismissed", note?: string (≤1000)}` → `UserReport`. Records the decision only; to act on a person, revoke their membership as usual. Repeating it on a closed report returns it unchanged. |
| GET | `/admin/societies/:id/listing-reports?status=open\|closed` | default `open` → `ListingReport[]`, newest first, max 100. `closed` = `dismissed` + `actioned`. |
| POST | `/admin/listing-reports/:id/dismiss` | `{note?: string (≤1000)}` → `ListingReport` (status `dismissed`). Unchanged if already closed. To take the listing down use `POST /admin/listings/:id/remove`, which marks its open reports `actioned`. |

```
UserReport = {
  id, societyId, status: "open"|"reviewed"|"dismissed",
  reason: "harassment"|"spam"|"scam"|"inappropriate"|"other", details: string|null,
  reporter: PartyInfo, reported: PartyInfo,       // PartyInfo in the report's society
  createdAt, reviewedAt: string|null, reviewNote: string|null
}

ListingReport = {
  id, societyId, status: "open"|"dismissed"|"actioned",
  reason: "prohibited_item"|"misleading"|"offensive"|"scam"|"other", details: string|null,
  reporter: PartyInfo,
  listing: {id, title, status, coverUrl: string|null, owner: PartyInfo},
  createdAt, reviewedAt: string|null, reviewNote: string|null
}
```

## Bookings (state machine: see infra/blueprint.md §5)

`state ∈ REQUESTED ACCEPTED DEPOSIT_HELD HANDOVER_PENDING ACTIVE OVERDUE RETURN_PENDING COMPLETED DISPUTED RESOLVED DECLINED EXPIRED CANCELLED`

**Response convention:** every `POST /bookings/:id/...` action below returns the fresh `BookingDetail` (status 200) unless another shape is stated. State-changing actions run as Temporal workflow updates, so the response already reflects the new state.

| Method | Path | Who | Effect |
|---|---|---|---|
| POST | `/bookings` | borrower | `{listingId, startsAt, endsAt, pricing?: "hourly"\|"daily"\|"weekend"}` → 201 `Booking` (REQUESTED). `pricing` is required for a paid listing (400 otherwise); for a free listing it is optional (default `daily`), the fee is always 0 and only the 30-day limit applies (no weekend window). 403 `blocked` if either party has blocked the other. 409 `OVERLAP` if busy. Fee: hourly = ceil(hours)×rate, daily = ceil(24 h days)×rate, weekend = flat. Max 30 days. 403 if the borrower has an unpaid dispute award or trust < 2.0. Weekend pricing: the booking must start no earlier than Fri 12:00 IST and end no later than Mon 12:00 IST of the same weekend (else 400). |
| GET | `/bookings?role=lender\|borrower&state=` | ✓ | → `Booking[]` |
| GET | `/bookings/:id` | party, or society/platform admin if DISPUTED/RESOLVED | → `BookingDetail` |
| POST | `/bookings/:id/accept` | lender | → ACCEPTED; `payment` is now populated. When no money has to move (free listing, and deposit 0 or `declared` mode) it goes straight on to **DEPOSIT_HELD** (see "Free listings"). 409 `OVERLAP` if another booking took the slot. 400 if the lender has no payout for the society's country (`upiVpa` on IN, `payRail`+`payHandle` on US) — only when a payment is due. Requires an approved membership and an `active` listing (409 `CONFLICT` otherwise); 409 `WINDOW_PASSED` once `now >= endsAt`. |
| POST | `/bookings/:id/decline` | lender | → DECLINED |
| POST | `/bookings/:id/cancel` | either party | allowed before ACTIVE → CANCELLED. If the lender had already confirmed payment, a refund is owed: `payment.refundDuePaise` = fee (declared) or fee + deposit (p2p), `refundPayment` to the borrower, `nextAction` `refund_deposit` (lender) / `confirm_refund` (borrower), and the 24 h refund timer runs (see Timers). |
| POST | `/bookings/:id/payment/claim` | borrower | `{utr?}`: "I've paid via UPI" (ACCEPTED only, no state change) Approved membership required. |
| POST | `/bookings/:id/payment/confirm` | lender | "Received". Fee (+ P2P deposit if any) → DEPOSIT_HELD. A prior claim is not required. Approved membership required; 409 `WINDOW_PASSED` once `now >= endsAt`. |
| POST | `/bookings/:id/media/presign` | party | `{phase: "handover"\|"return"\|"dispute", slot, mime: "image/jpeg"\|"image/png"\|"video/mp4"\|"video/quicktime", bytes, sha256 (hex), geo?: {lat, lng, accuracyM, capturedAt}\|null}` → 201 `{mediaId, uploadUrl}`. PUT the file to `uploadUrl` with exactly that `Content-Type` and `Content-Length`. handover/return: jpeg, mp4 or quicktime (iOS). dispute: png also allowed (web uploads); slots free-form (e.g. `dispute-1`). Objection photos for an ack use slot `objection` in the ack's phase. `geo` null/absent = the device had no fix: stored as **no location** (`withinGeofence: false`, `noLocation: true`), **never rejected**. Slot matches `^[A-Za-z0-9_-]{1,40}# BorrowVault API — route contract (Phase 1)
| POST | `/bookings/:id/media/:mediaId/finalize` | uploader | Server re-hashes (SHA-256 + size). 400 if it doesn't match (media is then permanently rejected: retake). Idempotent. → `{ok: true}` The server copies the upload to an immutable `evidence-final/...` key that no presigned URL targets, verifies the hash **on that copy**, serves only it, and deletes the upload. Media URLs always point at the final copy. |
| POST | `/bookings/:id/inspections` | party | `{phase, mediaIds, checklistAnswers: {[itemId]: {ok?, value?, note?}}, geo: {lat, lng, accuracyM, capturedAt}\|null}` → `Inspection`. `geo: null` = no fix: stored as no location, `withinGeofence: false`, never rejected. Media must be your own finalized uploads for that phase; every `photoSlotsSnapshot` slot covered; every checklist item answered. handover: both parties, HANDOVER_PENDING. return: **borrower only** (ACTIVE/OVERDUE → RETURN_PENDING); the lender gets 403 and reviews via `/inspections/ack`. Skills: `mediaIds: []`, `checklistAnswers: {}`. Re-submitting the same phase returns 200 with the existing inspection (idempotent; the first submission stands). |
| POST | `/bookings/:id/inspections/ack` | counter-party | `{phase, result: "agreed"\|"objected", note?, mediaIds?: string[]}` acks the OTHER party's inspection. `mediaIds` (≤5) = the acker's own finalized uploads for that phase with slot `objection`; returned in `Inspection.ack.media`. handover: borrower `agreed` on the lender's (with both submitted) → ACTIVE. return: lender `agreed` → COMPLETED; `objected` keeps RETURN_PENDING and the lender must raise a dispute within the same 24 h window. Repeating the same result is idempotent (200); a different result after acking is 409 `ALREADY_SUBMITTED`. |
| POST | `/bookings/:id/disputes` | party | `{category: "damage"\|"missing_part"\|"not_returned"\|"not_as_described"\|"late", description (10-2000), claimedPaise, mediaIds?}` → DISPUTED. From HANDOVER_PENDING/ACTIVE/OVERDUE/RETURN_PENDING. `mediaIds` = your finalized `dispute`-phase media. Claim cap: `max(depositPaise, replacementValuePaise ?? 0)` using the **booking's** `replacementValuePaise` (snapshot at creation; clients compute the cap from the booking, never the live listing); a borrower may alternatively claim up to fee + deposit. Awards can exceed the deposit: in p2p the lender keeps up to the deposit they hold (`awardFromDepositPaise`) and the excess is a debt; in declared mode the whole award is a debt. Debts settle via `award/paid-claim` → `paid-confirm`. |
| POST | `/bookings/:id/disputes/respond` | other party | `{responseText, offerPaise?}` (offer ≤ claim; once). Notifies the raiser by push + email (see "Dispute notices"). With an offer, the raiser's `nextAction` becomes `accept_offer` until the dispute is resolved. |
| POST | `/bookings/:id/disputes/accept-offer` | raiser | settles at `offerPaise` → RESOLVED. Allowed any time while DISPUTED (also after escalation). Notifies the responder by push + email. |
| POST | `/bookings/:id/disputes/ruling` | society admin (not a party, not same unit) or platform admin; **pilot societies: platform admin only** (403 `pilot_platform_rules`) | `{awardPaise ≤ claimedPaise, note}` → RESOLVED |
| POST | `/bookings/:id/deposit/refund-claim` | lender | "I've refunded": any refund owed (p2p deposit after COMPLETED, or fee/+deposit after a paid CANCELLED) |
| POST | `/bookings/:id/deposit/refund-confirm` | borrower | "Refund received" (stops the 24 h timer). 409 while a dispute is open; the ruling decides what is still owed (net of any refund already confirmed). |
| POST | `/bookings/:id/award/paid-claim` · `/award/paid-confirm` | award payer · award payee | settles an award recorded as debt. The payer is the party who did NOT raise the dispute (usually the borrower, but the lender when the borrower won). See `payment.awardPayerId`. |
| POST | `/bookings/:id/ratings` | party, after COMPLETED/RESOLVED | `{stars 1-5, punctual?, careful?, asDescribed?, comment?}` → 201 `{id, bookingId, rateeId, stars, punctual, careful, asDescribed, comment, createdAt}`. Once per party (409 `ALREADY_SUBMITTED`). |

`Booking = {id, state, country: "IN"|"US", listing: {id, title, kind, category}, lender: PartyInfo, borrower: PartyInfo, startsAt, endsAt, pricing, feePaise, depositPaise, replacementValuePaise: number|null, platformFeePaise (0 in Phase 1), myRole: "lender"|"borrower"|"admin", nextAction: string|null, deadlineAt: string|null}`. `country` is the booking's society country; clients render every `*Paise` amount in that currency.

`PartyInfo = {id, displayName, towerName, flatNo, trust}`, `trust = {score, completed, disputesLost, axes}`. `axes` is per-rating-axis reputation `{punctual, careful, asDescribed}` where each is `{yes, total}` (yes answers out of all non-null ones among ratings this user received), or `null` until their first rating. Recomputed with `trust.score`; it does not feed the score formula (blueprint §4), it's a display signal.

`BookingDetail = Booking & {society: {id, name, country: "IN"|"US", timezone: string, centerLat, centerLng, radiusM}, checklistSnapshot, photoSlotsSnapshot, payment: Payment|null, inspections: Inspection[], dispute: Dispute|null, events: [{fromState, toState, reason, at}], conversationId: string|null}`. `conversationId` = the chat between this booking's lender and borrower about this listing (see "Chat"), or `null` if neither has opened it yet; a party gets or creates it with `POST /bookings/:id/conversation`.

`PaymentInstruction = {rail: "upi"|"venmo"|"zelle"|"cashapp"|"paypal", link: string|null, text: string, handle: string, amountMinor: number}`. The borrower follows this to pay a party: `link` opens the payee's app (`upi://…` on IN; Venmo/Cash App/PayPal web links on US) and is **null for Zelle** (no URL scheme — show `text` and let the user copy `handle`). The rail is UPI for an `IN` society and the payee's chosen `payRail` for a `US` one (dual-country, infra/regional-support.md §8).

`Payment = {depositMode: "declared"|"p2p", feePaise, depositPaise, feePayment: PaymentInstruction|null, depositPayment: PaymentInstruction|null, refundPayment: PaymentInstruction|null, awardPayment: PaymentInstruction|null, claimedAt, confirmedAt, utr, depositStatus: "none"|"pending"|"declared"|"held_by_lender"|"refund_claimed"|"refunded"|"released", refundDuePaise, refundClaimedAt, refundConfirmedAt, awardPaise, awardFromDepositPaise, awardStatus: "none"|"debt_recorded"|"settled_from_deposit"|"paid_claimed"|"paid", awardPayerId, awardPayeeId}`. `null` until the lender accepts. Each `*Payment` is `null` when there is nothing to pay on that leg (e.g. a free listing: `feePayment` is null). p2p + lender wins: up to the deposit is kept by the lender (`awardFromDepositPaise`) and `refundDuePaise` = deposit − that. Any excess makes `awardStatus: "debt_recorded"` with `awardPayment` for `awardPaise − awardFromDepositPaise`; otherwise `awardStatus` is `settled_from_deposit`.

UPI intent format: `upi://pay?pa=<vpa>&pn=<urlencoded name>&am=<rupees with 2 decimals>&cu=INR&tn=<urlencoded "BV-<first 8 of booking id> <purpose>">`, purpose ∈ `rental fee` · `deposit` · `deposit refund` · `dispute award`.

`Inspection = {id, phase, party: "lender"|"borrower", checklistAnswers, withinGeofence, noLocation, submittedAt, media: Media[], ack: {result, note, at, media: Media[]}|null}`

`Media = {id, slot, url (presigned GET, 10 min), mime, receivedAt, withinGeofence, noLocation, clockSkewFlag}`

`Dispute = {id, raisedBy: userId | "system", raisedBySystem, category, description, claimedPaise, responseText, offerPaise, status, awardPaise, rulingNote, resolvedAt, createdAt, escalatedAt, deadlineAt, media?}`. `raisedBy` is `"system"` for the auto-raised p2p refund dispute (on the borrower's behalf). `media` (in `BookingDetail` only) = the dispute evidence, `Media[]`. `status ∈ open awaiting_response under_review escalated resolved withdrawn`.

`nextAction` values (so clients don't re-derive the state machine): `accept_or_decline`, `wait_lender`, `pay`, `confirm_payment`, `wait_payment`, `handover_inspect`, `handover_ack`, `wait_handover`, `return_inspect`, `review_return`, `wait_review`, `respond_dispute`, `accept_offer`, `wait_ruling`, `refund_deposit`, `confirm_refund`, `pay_award`, `confirm_award`, `rate`, `null`. `review_return` = the lender hasn't acked the borrower's return yet, OR objected and should now raise a dispute. `accept_offer` = DISPUTED, you raised the dispute (the borrower, for a system-raised one), and the other party responded with a settlement offer you can accept (it stays open until a ruling, also after escalation); otherwise the raiser gets `wait_ruling`. Clients badge bookings whose `nextAction` is `accept_offer` ("offer waiting"), derived from `GET /bookings` with no extra endpoint. `deadlineAt` = when the next timer fires if nobody acts.

## Chat (lender ↔ borrower)

One **conversation per (listing, borrower)**. Its participants are exactly the listing owner (`myRole: "owner"`) and that borrower (`myRole: "borrower"`). A prospective borrower opens it from a listing ("Ask a question") before booking; the same conversation carries on through every booking of that listing by that borrower. Text only. **Messages are immutable**: there is no edit or delete route (they can be dispute evidence), and the database rejects UPDATE/DELETE on messages.

**Delivery is polling** (no websockets). While a chat is open, poll `GET /conversations/:id/messages?after=<id of the newest message you hold>` about every 5 s; use `GET /conversations/unread` for badges. A new message also sends a **push notification** to the other participant's registered app devices (see "Push notifications" below) and, throttled, an **email** (see "Chat email notices" below), so web-only residents (the Android app is a TWA of the website, with no push) still hear about replies.

| Method | Path | Who | Body → Response |
|---|---|---|---|
| POST | `/conversations` | borrower-to-be | `{listingId}` → `Conversation`: **200** if the caller already has a conversation on that listing, **201** if it was just created. 403 `{error: "cannot_message_own_listing", code: "FORBIDDEN"}` for the listing's owner. Creating a new one needs an **approved** membership in the listing's society and a listing that isn't `archived` or `removed` (`active` and `paused` are fine); otherwise 404 (unknown listing, other society, pending/revoked membership, archived/removed: all look the same). 403 `{error: "blocked", code: "FORBIDDEN"}` when either side has blocked the other and no conversation exists yet. An existing conversation is always returned (200), whatever the listing/membership status. Rate limited: 20 / hour per user → 429 `{error: "rate_limited"}`. |
| POST | `/bookings/:id/conversation` | booking party (lender or borrower) | no body → `Conversation` for that booking's (listing, borrower), **200** existing / **201** created. Works for any booking state. 404 for anyone else (admins included: they use `BookingDetail.conversationId`). Rate limited: 20 / hour per user (separate bucket). |
| GET | `/conversations` | ✓ | → `ConversationSummary[]`, newest activity first (`lastMessageAt`, else `createdAt`), max 100. The borrower sees every conversation they opened; the **owner only sees conversations that have at least one message**. |
| GET | `/conversations/unread` | ✓ | → `{total: number, byConversation: {[conversationId]: number}}` (only conversations with unread > 0 appear in `byConversation`). Counts messages from the other participant after your read marker. |
| GET | `/conversations/:id` | participant, or eligible admin (below) | → `Conversation`. 404 otherwise. |
| GET | `/conversations/:id/messages?after=&before=&limit=` | participant, or eligible admin | → `{messages: Message[], hasMore: boolean}` (see Paging). Reading does **not** mark anything read. |
| POST | `/conversations/:id/messages` | participant | `{body: string}` → **201** `Message`. `body` is trimmed, then must be 1–2000 characters (Unicode code points): 400 `{error: "message_empty"\|"message_too_long", code: "VALIDATION"}`. 403 `{error: "blocked", code: "FORBIDDEN"}` when either participant has blocked the other. 409 `{error: "conversation_closed", code: "CONFLICT"}` when `canSend` is false. 403 `{error: "participants_only", code: "FORBIDDEN"}` for an eligible admin. Rate limited: 30 / minute per user → 429 `{error: "rate_limited"}`. Sending also moves your read marker to your new message (everything before it counts as read for you). |
| POST | `/conversations/:id/read` | participant | `{upToMessageId?: uuid}` → **204** (send `{}` to mark everything read; an empty body with `Content-Type: application/json` is a 400). Moves your read marker to that message (it must belong to this conversation, else 400 `invalid_cursor`); without it, to the latest message. The marker never moves backwards. 403 `participants_only` for an eligible admin. |
| POST | `/messages/:id/report` | participant | `{reason: string}` (trimmed, 5–500 chars, else 400) → **201** `{id, messageId, status: "open", createdAt}`. Only the **other** participant's messages: 403 `{error: "cannot_report_own_message", code: "FORBIDDEN"}`. Once per message per reporter: 409 `{error: "already_reported", code: "CONFLICT"}`. 403 `participants_only` for an eligible admin; 404 for everyone else. The society's admins are emailed (best effort, no message content; link `/admin/<societyId>/reports`). Rate limited: 20 / hour per user. |

There are **no** `PATCH`/`PUT`/`DELETE` routes for conversations or messages.

**Who may send (`canSend`).** Never while either participant has blocked the other (see "Users: blocking and reporting"). Otherwise a participant may send when **either** (a) a booking of this listing by this borrower is live (`REQUESTED ACCEPTED DEPOSIT_HELD HANDOVER_PENDING ACTIVE OVERDUE RETURN_PENDING DISPUTED`) or changed state within the last **7 days** (covers refund/award follow-ups after COMPLETED/RESOLVED/CANCELLED), **or** (b) the listing isn't `archived` or `removed` **and** the sender has an approved membership in the society. Otherwise the conversation is read-only for them (`canSend: false`, send → 409 `conversation_closed`). Participants can always read their conversations, even after the listing is archived or their membership is revoked.

**Admin read access (disputes).** While any booking of this listing by this borrower is `DISPUTED` or `RESOLVED`, the society's admins and platform admins can read the **whole** conversation (`GET /conversations/:id` and `/messages`), read-only, with `myRole: "admin"`, `canSend: false`, `unreadCount: 0`. The arbiter rule applies: an admin who lives in either participant's unit gets 404. Admins find the conversation through `BookingDetail.conversationId` on `GET /bookings/:id` (`null` = the parties never chatted). Admins can't send, mark read or report (403 `participants_only`).

**Paging.** `limit` 1–100, default 50. `after` and `before` are message ids from this conversation (400 `invalid_cursor` otherwise; 400 if both are given). `messages` is **always oldest first**.
- no cursor: the newest `limit` messages; `hasMore` = older messages exist (page back with `before=<messages[0].id>`).
- `before=<id>`: the `limit` messages just older than `id`; `hasMore` = still older ones exist.
- `after=<id>`: the `limit` messages just newer than `id`; `hasMore` = more new ones exist (fetch again immediately with `after=<last id>`). Polls use this.

Messages are totally ordered (a server-side sequence; a later message never appears before an earlier one), so `after=` polling never skips a message. Clients must not reorder by `createdAt`.

```
Message = {id, senderId, body, createdAt}

Conversation = {
  id, societyId,
  listing: {id, title, status: "active"|"paused"|"archived"|"removed", coverUrl: string|null},
  owner: PartyInfo, borrower: PartyInfo,
  myRole: "owner"|"borrower"|"admin",
  canSend: boolean,
  blockedByMe: boolean,            // the caller has blocked the other participant (false for admins)
  unreadCount: number,             // for the caller; 0 for admins
  activeBookingId: string|null,    // newest live booking of this listing by this borrower (live = the states listed under canSend (a))
  bookings: [{id, state, startsAt, endsAt}],   // every booking of this listing by this borrower, newest first
  createdAt, lastMessageAt: string|null
}

ConversationSummary = {
  id, societyId,
  listing: {id, title, status, coverUrl: string|null},
  other: PartyInfo,                // the other participant
  myRole: "owner"|"borrower",
  lastMessage: {id, senderId, body, createdAt} | null,   // body truncated to 140 chars (ends with "…" when cut)
  lastMessageAt: string|null,
  unreadCount: number,
  activeBookingId: string|null
}
```

### Push notifications (Expo push service)

Sending a message (`POST /conversations/:id/messages`) notifies the **other participant** only: never the sender, and never admins (admins only read). Delivery is best effort and **fire-and-forget**: the push runs in the background and can never delay or fail the send route (still 201).

- **Who.** Skipped when the recipient has `chatPushEnabled: false` or no registered tokens. Every token the recipient has registered gets the message.
- **Payload.** `POST https://exp.host/--/api/v2/push/send`, JSON array in batches of ≤ 100, 5 s timeout. `Authorization: Bearer <EXPO_ACCESS_TOKEN>` is sent only when that optional env var is set.
  ```
  { to: <token>,
    title: <sender displayName>,
    body: "<listing title>: <message preview>",   // preview = the message, truncated to 100 chars ("…" when cut)
    data: { type: "chat", conversationId },
    sound: "default", priority: "high",
    channelId: "chat" }                          // the app's Android "Messages" channel
  ```
- **Throttle.** At most **one push per (conversation, recipient) per 60 s**, **unless** the recipient has read past the previously pushed message (their read marker ≥ its sequence); then the next message pushes straight away. The throttle state is **in memory, per API process** (borrowvault-api is one container; a restart forgets it, which at worst sends one extra push).
- **Tickets.** A ticket with `details.error: "DeviceNotRegistered"` deletes that token. Other ticket errors and transport failures are logged and dropped (no retry). Push **receipts are not polled** in Phase 1, so a token that only fails at the receipt stage stays until a later ticket reports `DeviceNotRegistered`.
- **Other pushes.** A co-admin nomination also pushes the nominee (`data.type: "admin_nomination"`, see "Co-admin nominations"), and a join request pushes the society's admins (`data.type: "join_request"`, see "Join request notice"). They ignore `chatPushEnabled` and the chat throttle.
- **Clients.** Tapping the notification opens `/chat/<conversationId>` (from `data.conversationId`). The app suppresses the banner while that conversation is already on screen. Web has no push (it gets the chat email instead).

#### Chat email notices

Sending a message (`POST /conversations/:id/messages`) also emails the **other participant** (never the sender, never admins), alongside the push above. Fire-and-forget like the push: it never delays or fails the send (still 201).

- **Who.** Skipped for a deleted account (tombstone address), a missing address, or `chatPushEnabled: false`. That one switch (`PATCH /me`, web Profile "Email me about new chat messages", app Notifications card) turns off both chat push and chat email.
- **Throttle.** At most **one email per (conversation, recipient) per 45 min**. The slot is claimed in Postgres (`chat_email_throttle`, one row per conversation + recipient, atomic `INSERT … ON CONFLICT DO UPDATE … WHERE last_sent_at < now() - 45 min`), so it holds across API restarts and instances. The slot is claimed before sending: a failed send is not retried (best effort, like every notice).
- **Content.** Subject `New message from <sender displayName>` (`New message on BorrowVault` without a name). Body: the sender, the listing title, the message preview (same 100-char preview as the push), a **Reply** button to `<WEB_ORIGIN>/messages/<conversationId>` with the raw link, and a footer naming the throttle. Country wording follows the conversation's society (`neighbour` IN / `neighbor` US).

#### Dispute notices (push + email)

Sent by the API after the change commits, fire-and-forget: a failure never fails the route or retries the Temporal activity. Email goes over the usual mailer (SMTP), HTML + text, with a button and the raw link to `<WEB_ORIGIN>/bookings/<bookingId>`. Deleted accounts get neither.

| When | To | Push title / email subject |
|---|---|---|
| `disputes/respond` **with** `offerPaise` | raiser | push `<responder> offered ₹X to settle the dispute on <item>` / email `<responder> offered ₹X to settle your dispute`. The email shows the item, the claim vs the offer, the responder's note, and what to do: accept (settles at once), or leave it and the arbiter (a society admin; the BorrowVault team in a pilot society) rules, escalating to the BorrowVault team 72 h after the dispute was raised. The offer stays open until a ruling. |
| `disputes/respond` **without** an offer | raiser | `<responder> responded to your dispute` (with their note and what happens next) |
| `disputes/accept-offer` | responder | `<raiser> accepted your ₹X offer; dispute settled`. The responder gets this instead of the generic "Dispute resolved" email; the raiser still gets that one. |

Dispute pushes go to **every** token the recipient registered (not gated by `chatPushEnabled`, which is about chat), with `data: {type: "booking", bookingId}` and `channelId: "default"` (the app's Android "Bookings" channel). Tapping one opens the booking (`/booking/<bookingId>` in the app).

### Reported messages (society admin; platform admins too)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/societies/:id/message-reports?status=open\|reviewed` | default `open` → `MessageReport[]`, newest first, max 100. 404 non-member, 403 `society_admin_required` for a resident. Reports on conversations where the caller is a participant or lives in a participant's unit are **left out** (arbiter rule). |
| POST | `/admin/message-reports/:id/review` | `{note?: string (≤1000)}` → `MessageReport` (status `reviewed`). Repeating it on a reviewed report returns it unchanged (200). 404 for unknown ids, other societies, and reports hidden from the caller by the arbiter rule. |

```
MessageReport = {
  id, status: "open"|"reviewed", reason, createdAt,
  reviewedAt: string|null, reviewNote: string|null,
  reporter: {id, displayName},
  conversation: {id, listing: {id, title}, owner: PartyInfo, borrower: PartyInfo},
  message: Message,          // the reported message
  context: Message[]         // up to 5 messages before and 5 after it, plus the message itself, oldest first
}
```

A report doesn't give the admin access to the rest of the conversation; only a DISPUTED/RESOLVED booking does (above). Reviewing records the decision only: messages are never hidden or deleted.

## Timers (Temporal workflow `bookingWorkflow`, task queue `borrowvault`)

- REQUESTED: 12 h → EXPIRED
- ACCEPTED: 2 h without lender confirmation → EXPIRED
- DEPOSIT_HELD: at `startsAt − 1 h` → HANDOVER_PENDING (skills, which have no handover inspection, go straight on to ACTIVE)
- HANDOVER_PENDING: `startsAt + 24 h` → CANCELLED (lender no-show: a trust strike, −0.3 per no-show in 12 months). If payment was confirmed, a refund is owed exactly as for a cancel.
- ACTIVE: at `max(endsAt, activatedAt + 1 h)` → OVERDUE (a late handover still gets an hour, and an OVERDUE caused by a late handover carries no trust penalty), with nudges at +1/+6/+24 h and an admin alert at +48 h after going overdue. `deadlineAt` for ACTIVE uses the same clock.
- RETURN_PENDING: 24 h of lender silence → COMPLETED. An `objected` ack with no dispute raised in that window also auto-completes.
- DISPUTED: 72 h → escalated (platform admin notified). In a pilot society the platform admins are also emailed when the dispute is raised, since only they can rule.
- Refund owed (p2p deposit after COMPLETED, or fee/+deposit after a paid CANCELLED): 24 h without `refund-confirm` → auto dispute (`category: "late"`, `raisedBy: "system"` on behalf of the borrower; COMPLETED/CANCELLED → DISPUTED is a system-only move). Its ruling's `awardPaise` = the amount the lender must still refund.

## Contact

| Method | Path | Auth | Body | Result |
|---|---|---|---|---|
| POST | `/contact` | — (a bearer token, if sent, adds the user id to the email) | `{ name (1–120), email, topic: "general"\|"safety"\|"payments"\|"delete_data"\|"other", message (1–4000), website? }` | 204; 429 `rate_limited`; 503 `mailer_unavailable` |

The web's `/contact` form. Relays the message to `OPS_EMAIL` (default `support@3pandalabs.com`) through the normal mailer, with **Reply-To = the sender's email**, so ops answers straight from the inbox. Nothing is stored: the email is the record. Same shape as TransitVault's.

- `website` is a honeypot (hidden on the form). When it's non-empty the API answers 204 and sends nothing.
- Unlike every other send, a failure here is **not** silent: if the mailer is off or the send failed, the API answers 503 `mailer_unavailable` and the web shows the support address to write to directly.
- 5 per hour per IP and 40 per hour across all callers (caps a flood of the one inbox).

## Ops

**Request logs.** Fastify request logs keep the method and **path only**: any query string is replaced by `?[redacted]`, so search terms (`GET /listings?q=`), storage keys (`/storage/url?key=`) and the like never reach the 30-day logs.

| GET | `/health` | → `{ok: true, commit, startedAt}` |
| GET | `/metrics` | `Authorization: Bearer <METRICS_TOKEN>`. Uses the shared envelope; `collector.ts` is copied verbatim from evitevault; app key `"borrowvault"`. `counts` keys: `users, liveSocieties, pilotSocieties, approvedMembers, pendingMembers, adminRequestsPending, activeListings, bookings, openBookings, completedBookings, openDisputes, activeSessions, conversations, messagesLast24h, openMessageReports, lifetimeBookingsCreated, lifetimeBookingsCompleted, lifetimeListingsCreated`. The three `lifetime*` keys are sums over `platform_stats_daily` (see "Lifetime stats"), so they survive the 3-year purge and lag the live tables by up to an hour. |

### Lifetime stats (`platform_stats_daily`)

Non-personal activity counts that outlive the personal data they were counted from (Privacy Policy, "Statistics we keep"). One row per **IST calendar day** per society; primary key `(day, society_id)`.

| Column | Meaning |
|---|---|
| `day` | `date`, Asia/Kolkata |
| `society_id` | `uuid`, **no foreign key**: the counts must survive the society row. A society is an organisation, not a person, and per-society counts are needed to judge pilots |
| `bookings_created` | bookings created that day |
| `bookings_completed` | bookings that first reached `COMPLETED` or `RESOLVED` that day (one finished lending = one finished borrowing) |
| `disputes_raised` | disputes raised that day |
| `listings_created` | listings created that day |
| `listings_active` | gauge: active listings at the last rollup that day. Null on backfilled days |
| `members` | gauge: approved memberships at the last rollup that day. Null on backfilled days |
| `updated_at` | when the rollup last wrote the row |

Counts only: no user ids, names, flats, text or keys, ever. Don't add a column that could identify a person.

**Rollup.** The worker process (`borrowvault-worker`) runs it at start and then hourly (`api/src/lib/platformStats.ts`). Each run recomputes the event counts for the last 3 IST days from the live tables and upserts them, then upserts today's gauges for every live society. It is idempotent: re-running gives the same rows. If the table is empty (first run), it backfills every day from the oldest data instead. Days older than the 3-day window are never rewritten, so purging old personal data can't lower them. Lifetime totals = `sum(...)` over all rows.

## Data retention (Privacy Policy section 7)

Rule: personal data is kept for **3 years after the person's last activity** (the later of their last sign-in and the end of their last booking, dispute or admin request; closing the account counts as activity), then deleted. Logs and database backups roll over at 30 days.

**No purge job exists yet. One must ship before 2029-11** (3 years after launch, when the first data qualifies). It must:

- **Delete** for each user past the rule: the `users` row and its sessions, reset tokens and push tokens; their memberships and proof files; their admin requests and `admin-docs/` files; their listings and listing photos; and, for bookings where **both** parties are past the rule, the booking with its events, payments, inspections and evidence media (R2 objects too), disputes, dispute messages, ratings, conversations, messages and message reports.
- **Anonymise, not delete,** shared records whose other party is still active: replace the departed user with a tombstone (no name, email, phone, VPA, flat) so the active resident's history still makes sense.
- **Hold** anything tied to an open dispute, an unpaid award or a legal hold until that ends.
- **Keep** `platform_stats_daily` untouched, and `societies` rows (organisations, not people). Only purge data older than the rollup's 3-day window, which the 3-year rule always is.
- Confirm the Coolify backup schedule keeps no more than 30 days of backups, so purged data leaves backups within 30 days.
