# BorrowVault — Dual-country support (India + USA)

Date: 2026-12-03. Status: **design / in progress.** Companion to `infra/blueprint.md` (the v1 India design). This doc explains how one BorrowVault serves both India and the USA, and tracks the code work.

---

## 0. TL;DR decisions

| Area | Decision | Why |
|---|---|---|
| **Model** | Region is a property of the **society**, not the app. Add `country` (`IN` \| `US`) to `societies`. A resident inherits it from the society they join | Everything is already scoped to one verified community; a community is in exactly one country. Mumbai tower and Texas HOA coexist in the same DB/deploy/binary — each resident only ever sees their own society's locale |
| **Mobile** | **One Expo app, one Google Play listing** available in both countries. Country read at runtime from `society.country`. No second app, no second package name | No in-app purchases / Play Billing (payments are P2P links, platform holds no money), so nothing forces regional binaries. Play localizes store listings *within* one app. See §6 |
| **Money storage** | Keep `*_paise` `bigint` integer **minor units** unchanged. INR paise and USD cents are both 1/100, so all `/100` math stays valid | Storage is already currency-neutral; only *formatting* and the `cu=INR` constant assume India |
| **Money display** | One `formatMoney(minor, country)` helper per platform replaces the four INR-only formatters | Single switch point for `₹`/`en-IN` vs `$`/`en-US` |
| **Payments (IN)** | UPI intent links to the lender's VPA — unchanged | Today's Phase-1 rail |
| **Payments (US)** | No-custody P2P deep links to the lender's handle: **Venmo + PayPal.Me** first, Cash App + Zelle next | Keeps the "platform never holds money" invariant. 3PandaLabs (NJ LLC) *could* be a US merchant via Stripe, but that's a later phase — Phase 1 stays link-only in both countries |
| **Payment seam** | Branch on `society.country` inside `depositProvider(...)` / `api/src/payments/provider.ts`. Generalize `api/src/lib/upi.ts` into a `PaymentRail` that returns `{ deepLink, instructions }` | The `DepositProvider` interface already exists as the seam; booking code never changes |
| **Lender handle** | Add a rail-tagged payout handle on `users` alongside `upiVpa` (e.g. `payRail` + `payHandle`), validated per rail | US lenders have no VPA |
| **Phone** | Dial code + validation driven by the society's country (`+91` / `+1`) | Today `+91` is hard-coded in client normalisation and copy |
| **Terminology** | Country-driven term map for high-visibility copy: "society"→"community", "flat"→"unit", "neighbours"→"neighbors". **Keep all identifiers** (`societyId`, routes, table/enum names) as-is — reword only human-visible strings | No central dictionary exists today; ~50+ files carry copy. Functional layers (money/payments/phone) land first; copy follows |
| **Legal** | Per-country Terms / Privacy variants, selected by the viewer's society country | UPI/India-specific clauses don't apply in the US |
| **Timezone** | Add a per-society `timezone` (default `Asia/Kolkata` for IN, `America/New_York` for US). Don't hard-code one US zone | The US spans zones; IST is a fixed offset baked into client code today |

---

## 1. Why one society-scoped `country`, and not an app-wide mode

BorrowVault is intra-community: a listing, a booking, a dispute — all live inside one verified society, and residents only ever see their own. So the honest place for region is the society row. Consequences:

- The India user and the US user run **identical code**; only data differs. No feature flags, no build variants.
- The switch happens **once, at society creation** (the admin picks the country). Residents never choose a country — they inherit it by joining.
- A future third country is one more enum value + one more `RegionConfig` entry, not a new app.

Everything below derives from that one field through a single resolver, `RegionConfig`:

```ts
type Country = "IN" | "US";
interface RegionConfig {
  country: Country;
  currency: "INR" | "USD";
  currencySymbol: "₹" | "$";
  locale: "en-IN" | "en-US";
  paymentRail: "upi" | "us_p2p";
  dialCode: "+91" | "+1";
  communityTerm: string;   // "society" | "community"
  unitTerm: string;        // "flat" | "unit"
  defaultTimezone: string; // "Asia/Kolkata" | "America/New_York"
}
```

One `regionFor(country)` on the API, mirrored thin on web and app (the clients receive `country` + a resolved config on the society payload, so they don't re-derive rules).

---

## 2. Surface area (from the code map, 2026-12-03)

Storage is already currency-neutral (`*_paise` bigint everywhere). The India assumptions live in formatters, the UPI rail, phone handling, and copy — not in the money columns.

### 2.1 Schema / migration
- `api/src/db/schema.ts:158-173` — add `country` to `societies` (first-class column, default `'IN'`, backfill existing rows to `IN`) + optional `timezone`.
- Creation paths that must capture country: `api/src/routes/admin.ts:297-347` (platform direct create), `api/src/lib/adminApproval.ts:99-107` + `newSocietyPlan`, `api/src/db/seed.ts:55-63`. Request intake: `adminRequests` fields `schema.ts:279-289`, forms `web/src/app/(app)/societies/register/page.tsx`, `app/app/admin-requests.tsx`.
- Contract/types: `api/ROUTES.md` Society contract, `web/src/lib/types.ts`, `app/src/lib/types.ts`.

### 2.2 Money (four formatters → one per platform)
- `api/src/booking/disputeNoticeText.ts:13-30` — `rupees()`, `istTime()`.
- `api/src/lib/upi.ts:10` — `paiseToRupees()` + `cu=INR`.
- `web/src/lib/format.ts:7-40,76` — `inr`/`formatINR`, `en-IN`, TZ.
- `app/src/lib/format.ts:5-38` — hand-rolled `groupIndian`/`formatPaise`, fixed IST offset.
- Raw `Rs ${x/100}` strings: `api/src/booking/service.ts:304,458,952`.
- Hard-coded `₹` copy / `lang="en-IN"`: `web/src/app/page.tsx`, `terms/page.tsx`, `privacy/page.tsx`, `(app)/platform/page.tsx`, `components/adminRequests.tsx`, `lib/api.ts:129`, `lib/listing.ts`, `ListingForm.tsx`, `layout.tsx:33`; app `listing/new.tsx`, `booking/[id]/dispute.tsx`.

### 2.3 Payments
- `api/src/lib/upi.ts` (whole file — UPI scheme, VPA, INR) → generalize to `PaymentRail`.
- `api/src/payments/provider.ts` — the `DepositProvider` seam; branch on country here.
- `api/src/booking/view.ts:161-177` — `feeUpiIntent`/`depositUpiIntent`/`refundUpiIntent`/`awardUpiIntent` → rail-neutral deep links.
- Lender handle: `users.upiVpa` `schema.ts:46`; validation `api/src/routes/societies.ts:43`, `UPI_VPA_RE` in `api/src/lib/upi.ts:5`; mirrors `app/src/lib/validation.ts`, `web/src/lib/format.ts:74`.
- Labels/renderers: `app/src/lib/labels.ts:28,40,42`, `web/src/components/bookings.tsx:14,26`, `web/src/components/UpiPay.tsx`, `app/app/booking/[id]/index.tsx`, `app/src/lib/booking.ts` (`openUpi`).

### 2.4 Phone
- `api/src/routes/auth.ts:26` (`phoneSchema`), `web/src/lib/format.ts:76` (`PHONE_RE` + usages in signup/profile), `app/src/lib/validation.ts:8-12` (`normalisePhone` re-prefixes `+91`). No dial-code UI exists yet.

### 2.5 Terminology / legal
- No central dictionary except `app/src/lib/labels.ts`. Densest copy: `web/src/app/(app)/admin/[societyId]/page.tsx`, `terms/page.tsx`, `privacy/page.tsx`, `page.tsx`, `societies/register`, `admin-requests/new`, `platform/page.tsx`; app `(tabs)/profile.tsx`, `onboarding/*`, `admin/join-requests.tsx`.
- Keep identifiers (`societyId`, routes, `societies`/`towers`/`units` tables, `society_admin` role). `units.flat_no` / `towers` stay as columns; only reword display labels.

---

## 3. Phasing

| Phase | Scope | Risk | Ships value |
|---|---|---|---|
| **A — Foundation** ✅ | `country` (+`timezone`) column + migration (backfill `IN`), `RegionConfig` resolver (`api/src/lib/region.ts`), Society type/contract, platform create captures country | Low — no behavior change for existing IN societies | Nothing user-visible; unblocks the rest. **Done 2026-12-03** on `feat/dual-country-foundation` (typecheck + `test/region.test.ts` green) |
| **B — Money** | Replace the four formatters with `formatMoney(minor, country)`; fix `Rs`/`₹`/`en-IN` sites | Low–med | USD societies show `$` correctly |
| **C — Payments** | `PaymentRail` abstraction, US P2P deep links, lender `payHandle`/`payRail`, rail-neutral booking view | Med | US lenders/borrowers can transact |
| **D — Onboarding / phone** 🟡 | Country picker at society creation, dial-code-aware phone validation + picker | Low–med | Clean US signup. **In progress 2026-12-03** (`feat/dual-country-onboarding`) — see §9 |
| **E — Copy / legal** | Term map for high-visibility copy, per-country Terms/Privacy | Low (mechanical, broad) | Native-sounding US product |

Each phase is its own PR per the repo's git flow (branch → PR → merge as `3pandalabs-admin`).

---

## 4. Invariants preserved

- Money stays integer minor units; no floats. `*_paise` column names kept (misleading for USD but a rename is pure churn — documented here instead).
- Platform never holds money, in **both** countries (UPI links / US P2P links).
- `booking.state` transitions, the no-overlap constraint, write-once evidence, and the 404-not-403 scoping rule are untouched.
- Identifiers and routes are never reworded — only user-visible strings.

---

## 5. Non-goals (for now)

- Stripe / card / merchant-of-record custody in the US (possible later via the NJ LLC; keep `DepositProvider` as the seam).
- Multi-currency *within* one society, or currency conversion.
- A country-switcher for residents (country is inherited, not chosen).
- Rewording the `towers`/`units`/`flat_no` schema (display-level only).

---

## 6. Google Play: one app, not two

**Decision: one Expo app, one Play listing, available in both India and the USA.** Reasoning:

- Country is inherited from the society, not chosen by the user — the same binary reads `society.country` and switches rail/currency/copy at runtime. India and US residents run identical code.
- Google Play lets one app be **available in many countries** from a single listing (chosen in the Play Console). No separate build or package needed.
- **No Play Billing**: payments are P2P links and the platform holds no money. Play Billing is the usual forcing function for regional complexity, and BorrowVault deliberately avoids it — so that class of problem doesn't apply.
- **Per-country store listings** (title, description, screenshots, store-shown name) localize *within* one app via Play's store-listing localization — a US shopper sees "neighbors/community" copy and `$` screenshots without a second app.

**When two apps would actually be needed** (none apply today): a different brand/package name per market; Play Billing with region-specific SKUs; or a feature that legally can't exist in the other market's binary.

**Caveat — lock in one `applicationId`** (e.g. `com.3pandalabs.borrowvault`). A published package name can't change and two listings can never share one, so committing to a single app now is also the safe default: you can split later, never merge. Same answer for the iOS App Store.

---

## 7. Open decisions (defaults chosen so work isn't blocked)

| # | Question | Default taken | Change if… |
|---|---|---|---|
| 1 | US payment rails, priority order | Venmo + PayPal.Me first; Cash App + Zelle next | the target US societies skew to one app |
| 2 | US term for "society" | **Community** (covers HOA / apartment / condo / neighborhood) | you prefer "Building" / "HOA" |
| 3 | US timezone | per-society `timezone`, default `America/New_York` | a single fixed zone is acceptable |
| 4 | Where `country` lives | first-class `societies.country` column (not the `settings` jsonb) | — |
| 5 | US unit term | "unit" / "apt" at display level; schema columns unchanged | — |

---

## 8. Phase C design — payments (US no-custody rails)

**Status: in progress (2026-12-03).** Keeps the Phase-1 invariant: the platform never holds money; every link/instruction points at the *payee's own* handle. No merchant account, no gateway, $0 cost. Generalizes the UPI rail (`api/src/lib/upi.ts` + the `DepositProvider` seam) without changing the booking state machine.

### 8.1 Payee handle model — one rail-tagged handle per user
A society is single-country, so a payee needs the handle for that country's rail. Decision: **one payout handle per user** (mirrors today's single `upiVpa`).
- `users.upiVpa` stays for IN (UPI), unchanged — preserves data + `UPI_VPA_RE`.
- Add `users.payRail` (`venmo` | `zelle` | `cashapp` | `paypal`, null until set) + `users.payHandle` (text, null). A US payee picks **one** rail from a dropdown of all four. Multi-rail (borrower chooses among several) is a future enhancement, not MVP.
- Effective payout for a booking: society `IN` → (`upi`, `upiVpa`); `US` → (`payRail`, `payHandle`). A US lender must set payRail+payHandle before lending (same gate as the VPA-before-lend check at accept).

### 8.2 Rails and link formats (`api/src/lib/paymentRail.ts`)
Amounts are the minor-unit value rendered as a major-unit decimal `"D.DD"` (same integer math as `paiseToRupees`; paise and cents are both 1/100). Reference note = `BV-<first 8 of booking id> <purpose>`.

| Rail | Link | Note carried? |
|---|---|---|
| `upi` (IN) | `upi://pay?pa=<vpa>&pn=<name>&am=<D.DD>&cu=INR&tn=<note>` (existing `buildUpiIntent`) | yes (`tn`) |
| `venmo` | `https://venmo.com/?txn=pay&audience=private&recipients=<handle>&amount=<D.DD>&note=<note>` | yes |
| `cashapp` | `https://cash.app/$<cashtag>/<D.DD>` | no → put reference in instruction text |
| `paypal` | `https://paypal.me/<handle>/<D.DD>USD` | no → reference in text |
| `zelle` | **none** (Zelle has no URL scheme) → `link: null` | n/a → "Send $X via Zelle to `<handle>`, reference BV-xxxx" |

Handle validation (leading `@`/`$` stripped): venmo `[A-Za-z0-9_-]{5,30}`; cashtag `[A-Za-z][A-Za-z0-9_]{0,19}`; paypal `[A-Za-z0-9]{1,20}`; zelle = US phone or email.

### 8.3 Contract change — payment intents become objects
`PaymentInstruction = { rail, link: string | null, text: string, handle: string, amountMinor: number }`. The booking view's `feeUpiIntent` / `depositUpiIntent` / `refundUpiIntent` / `awardUpiIntent` (currently `string | null`) become `feePayment` / `depositPayment` / `refundPayment` / `awardPayment` (`PaymentInstruction | null`). Clients: render a tap button when `link` is set; always show `text` + a copy-handle control (the only path for Zelle). `ROUTES.md` Booking contract + the "via UPI" labels (`app/src/lib/labels.ts`, web `bookings.tsx`) become rail-aware ("Pay via Venmo" / "Pay via Zelle" / …).

### 8.4 Out of scope for C
Gateway/custody (Stripe) stays a non-goal behind the seam. Timezone and copy (Phase D/E) unchanged.

---

## 9. Phase D design — onboarding & phone

**Status: in progress (2026-12-03).** Two parts.

### 9.1 Society country at self-serve creation
Until now only `POST /platform/societies` (staff API, Phase A) could set a country; the normal self-serve `new_society` admin request always made an IN society. Fix:
- `admin_requests.country` (`IN`|`US`, null→IN) — migration `0013`. Carried from the request onto `societies.country` in `newSocietyPlan` at approval.
- `newSocietyRequestBody` validation + `adminRequestInsert` + the `AdminRequest.proposedSociety` view all gain `country` (default `IN`). `ROUTES.md` updated.
- Forms (web `societies/register`, web `admin-requests/new`, app `admin-requests`) get a country dropdown (India / United States). A platform admin approving the request inherits the chosen country (no override needed).

### 9.2 Phone dial code (+91 / +1)
Phone is collected at **signup**, before any society, so it can't inherit a society country — the user picks a dial code.
- API `phoneSchema` now accepts E.164 for both: `+91` Indian mobile (starts 6–9) or `+1` US/Canada. Existing `+91…` numbers already match. Stored as E.164.
- Signup + profile forms (web + app) get a dial-code picker (🇮🇳 +91 default / 🇺🇸 +1) + national-number input, combined to E.164; client validators (`web PHONE_RE`, app `normalisePhone`) become dial-code-aware.

### 9.3 Out of scope for D
Terminology ("society"→"community" in the forms' copy) and per-country legal are Phase E. Timezone is its own phase.

---

## 10. Phase E design — copy & legal

**Status: in progress (2026-12-03).** The last phase; cosmetic, no behaviour change. Scope decided with the user: terminology on **high-visibility surfaces** only, and legal = **mechanics + TODO placeholders** (no fabricated binding US legal text).

### 10.1 Terminology (country-aware)
- New client helpers `web/src/lib/terms.ts` + `app/src/lib/terms.ts`: `terms(country)` → `{ community, communityCap, neighbours, unit, unitCap }`. IN keeps "society"/"flat"; US reads "community"/"unit", "neighbors". **Only human-visible copy** — never identifiers/routes/field names (`societyId`, `flatNo`, `society_admin`, routes, tables stay).
- Applied where the society country is in scope: web admin console (`admin/[societyId]`), onboarding/join, listings header ("verified <neighbours> in <name>"), profile; app `(tabs)/index`, `(tabs)/profile`, `onboarding/*`, `admin/join-requests`. Logged-out **landing** uses neutral vocabulary (`NEUTRAL_TERMS`).

### 10.2 Currency labels (remaining static ₹)
- `currencySymbol(country)` added to both `format.ts`. Swap static `₹` labels where a country is in scope: claim/award "(₹)" inputs, price "(₹)"/"in rupees" hints, the `₹5,000` pilot cap (value is `500000` minor units = ₹5,000 **or** $5,000 — only the symbol varies, format via `formatMoney(500000, country)`).

### 10.3 Legal (mechanics + TODO)
- Terms/Privacy: neutralize India-only **mechanics** (UPI → "your payment app / UPI", ₹ → currency) and "society"→community where possible. Substantive US clauses (governing law, data-protection regime e.g. CCPA, arbitration/jurisdiction) are left as clearly-marked `TODO: US legal review` placeholders — **not fabricated**. Public legal pages have no society context, so default to IN content with the US gaps marked.

### 10.4 Also
- Country read-only on the web platform-admin request review UI (deferred from Phase D).

---

## 11. Register address flow (free version + paid seam)

**Status: in progress (2026-12-04).** User chose the free version (no paid provider) with a seam for Google Places later.

- Schema: `state` + `postal_code` on `admin_requests` (new_society) and `societies`, migration `0014`. Carried through validation → insert → `newSocietyPlan` (onto the society) → `proposedSociety` view. ROUTES.md updated.
- `web/src/lib/geoData.ts`: static `statesFor(country)` (50 US states+DC / 28 IN states + 8 UTs) and `postalMeta(country)` (ZIP 5-digit / PIN 6-digit label+regex). US state `code` = 2-letter abbr (matches the postal API); IN `code` = full name.
- `web/src/lib/postal.ts` — **the provider seam**: `lookupPostal(country, code)` → `{city, state}` via free CORS APIs (Zippopotam US / India Post). A hit also proves the code is real (the "not fake at the postal level" check). Swap this one function for Google Places / a paid verifier later.
- Register form: Country → **ZIP/PIN** text (onBlur → lookup → auto-fills city + state, flags an unknown code) → **State** dropdown (per country) → City (auto-filled, editable) → Address (text). The existing geo-pin (centerLat/Lng) still grounds it physically.
- **Deferred (paid):** street-level "prefilled addresses" dropdown + true address verification (Google Places / Loqate) — slot into `lookupPostal`'s seam.
