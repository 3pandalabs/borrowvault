"use client";

import { Archive, CalendarDays, Flag, ImageOff, Loader2, Pause, Pencil, Play, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { OpenChatButton } from "@/components/chat";
import { BlockButton, ReportListingDialog, ReportUserDialog } from "@/components/safety";
import { EmptyState, ErrorText, Field, FreeBadge, LoadError, Loading, Panel, PanelTitle, ReputationAxes, selectClass, TrustBadge } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, createBooking, errorMessage, getAvailability, getListing, openListingConversation, updateListing } from "@/lib/api";
import { formatMoney, formatRange, zonedLocalToIso } from "@/lib/format";
import { terms } from "@/lib/terms";
import { useAsync } from "@/lib/hooks";
import { categoryLabel, priceLine } from "@/lib/listing";
import { useSession } from "@/lib/session";
import type { Listing, OwnerListingStatus, PricingUnit } from "@/lib/types";

export default function ListingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const router = useRouter();
  const listing = useAsync(() => getListing(id), `listing:${id}`);

  if (listing.error) return <LoadError error={listing.error} onRetry={listing.reload} />;
  if (!listing.data) return <Loading />;
  const l = listing.data;
  const isOwner = l.owner.id === user.id;
  const photos = l.photoUrls ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-4">
        {l.videoUrl ? (
          <video src={l.videoUrl} controls playsInline className="aspect-video w-full rounded-2xl border border-line bg-black" />
        ) : null}
        <div className="overflow-hidden rounded-2xl border border-line bg-white">
          {photos.length ? (
            <div className="grid gap-1 sm:grid-cols-2">
              {photos.map((u, i) => (
                // eslint-disable-next-line @next/next/no-img-element -- presigned URL
                <img key={i} src={u} alt="" className={`w-full object-cover ${i === 0 ? "aspect-[4/3] sm:col-span-2" : "aspect-square"}`} />
              ))}
            </div>
          ) : (
            <div className="flex aspect-[16/7] items-center justify-center bg-zinc-100">
              <ImageOff className="size-10 text-zinc-300" />
            </div>
          )}
        </div>

        <Panel>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant={l.kind === "skill" ? "info" : "muted"}>{l.kind === "skill" ? "Skill" : "Item"}</Badge>
            <span className="text-sm text-fg-muted">{categoryLabel(l.category)}</span>
            {l.status === "removed" ? (
              <Badge variant="bad">Removed</Badge>
            ) : l.status !== "active" ? (
              <Badge variant="warn">{l.status}</Badge>
            ) : null}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{l.title}</h1>
          {l.isFree ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2">
              <FreeBadge large />
              <span className="text-sm font-medium text-emerald-800">
                {l.kind === "skill" ? "Offered for free by your neighbour" : "Lent for free by your neighbour"}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-lg">{priceLine(l)}</p>
          )}
          {l.kind === "item" && (!l.isFree || l.depositPaise > 0 || l.replacementValuePaise) ? (
            <p className="text-sm text-fg-muted">
              {l.isFree ? "Refundable deposit" : "Deposit"} {formatMoney(l.depositPaise, l.country)}
              {l.replacementValuePaise ? ` · Replacement value ${formatMoney(l.replacementValuePaise, l.country)}` : ""}
            </p>
          ) : null}
          {l.description ? <p className="mt-4 whitespace-pre-line text-sm text-fg">{l.description}</p> : null}
          <div className="mt-4 flex items-center gap-2 border-t border-line pt-4 text-sm">
            <span className="font-medium">{l.owner.displayName}</span>
            <span className="text-fg-muted">
              {l.owner.towerName} · {l.owner.flatNo}
            </span>
            <TrustBadge trust={l.owner.trust} />
          </div>
          {l.owner.trust.axes ? <ReputationAxes axes={l.owner.trust.axes} className="mt-3" /> : null}
          {!isOwner ? <OwnerSafety listing={l} onBlocked={() => router.push("/listings")} /> : null}
        </Panel>

        {l.kind === "item" && (l.checklistTemplate.length || l.requiredPhotoSlots.length) ? (
          <Panel>
            <PanelTitle>Checked at handover and return</PanelTitle>
            {l.checklistTemplate.length ? (
              <ul className="mb-3 list-inside list-disc text-sm text-fg-muted">
                {l.checklistTemplate.map((c) => (
                  <li key={c.id}>
                    {c.label}
                    {c.type === "choice" && c.options ? ` (${c.options.join(" / ")})` : ""}
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {l.requiredPhotoSlots.map((s) => (
                <Badge key={s} variant="outline">
                  📷 {s}
                </Badge>
              ))}
            </div>
          </Panel>
        ) : null}
      </div>

      <div className="space-y-4">
        {isOwner && l.status === "removed" ? (
          <Panel className="border-rose-200 bg-rose-50">
            <PanelTitle>
              <span className="flex items-center gap-2 text-rose-900">
                <ShieldAlert className="size-4" /> Removed by a society admin
              </span>
            </PanelTitle>
            {l.removal?.note ? (
              <p className="mb-2 whitespace-pre-wrap text-sm text-rose-900 [overflow-wrap:anywhere]">{l.removal.note}</p>
            ) : null}
            <p className="text-sm text-rose-900">
              {`Neighbours can't see it or book it any more. You can't edit it or put it back up. Bookings that were already under way carry on as normal.`}
            </p>
          </Panel>
        ) : isOwner ? (
          <Panel>
            <PanelTitle>This is your listing</PanelTitle>
            <p className="mb-3 text-sm text-fg-muted">Requests from neighbours show up in your bookings.</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/listings/${l.id}/edit`}>
                <Button>
                  <Pencil /> Edit listing
                </Button>
              </Link>
              <Link href="/bookings?role=lender">
                <Button variant="outline">Requests</Button>
              </Link>
            </div>
            <OwnerStatusControls listing={l} onChanged={listing.reload} />
          </Panel>
        ) : null}
        {!isOwner ? (
          <Panel>
            <PanelTitle>Questions first?</PanelTitle>
            <p className="mb-3 text-sm text-fg-muted">
              {`Ask ${l.owner.displayName} about condition, pickup or what's included before you book.`}
            </p>
            <OpenChatButton variant="outline" open={() => openListingConversation(l.id)}>
              Ask a question
            </OpenChatButton>
          </Panel>
        ) : null}
        {isOwner ? null : l.status === "active" ? (
          <RequestForm listing={l} />
        ) : (
          <EmptyState
            title="Not taking bookings right now"
            body="The owner has paused this listing."
            action={
              <Link href="/listings">
                <Button size="sm">Browse other listings</Button>
              </Link>
            }
          />
        )}
        <Availability listingId={l.id} timezone={l.timezone} />
      </div>
    </div>
  );
}

/** One-click status changes for the owner, so a paused/archived listing is obviously reversible. */
function OwnerStatusControls({ listing: l, onChanged }: { listing: Listing; onChanged: () => void }) {
  const [busy, setBusy] = useState<OwnerListingStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (l.status === "removed") return null;

  async function set(status: OwnerListingStatus) {
    setBusy(status);
    setError(null);
    try {
      await updateListing(l.id, { status });
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const label: Record<"active" | "paused" | "archived", string> = {
    active: "Active — visible and bookable",
    paused: "Paused — hidden, easy to bring back",
    archived: "Archived — hidden",
  };

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="mb-2 flex items-center gap-2 text-sm text-fg-muted">
        Status: <Badge variant={l.status === "active" ? "good" : "warn"}>{l.status}</Badge>
        <span className="text-xs">{label[l.status as "active" | "paused" | "archived"]}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {l.status !== "active" ? (
          <Button size="sm" disabled={busy !== null} onClick={() => set("active")}>
            {busy === "active" ? <Loader2 className="animate-spin" /> : <Play />} Reactivate
          </Button>
        ) : null}
        {l.status !== "paused" ? (
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => set("paused")}>
            {busy === "paused" ? <Loader2 className="animate-spin" /> : <Pause />} Pause
          </Button>
        ) : null}
        {l.status !== "archived" ? (
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => set("archived")}>
            {busy === "archived" ? <Loader2 className="animate-spin" /> : <Archive />} Archive
          </Button>
        ) : null}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** Block / report the owner, report the listing (non-owners only). */
function OwnerSafety({ listing: l, onBlocked }: { listing: Listing; onBlocked: () => void }) {
  const [dialog, setDialog] = useState<"user" | "listing" | null>(null);
  const [done, setDone] = useState<{ user?: boolean; listing?: boolean }>({});
  return (
    <div className="mt-3 flex flex-wrap items-start gap-2">
      {done.listing ? (
        <span className="inline-flex h-9 items-center gap-1 text-sm text-amber-700">
          <Flag className="size-4" /> Listing reported
        </span>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setDialog("listing")}>
          <Flag /> Report listing
        </Button>
      )}
      {done.user ? (
        <span className="inline-flex h-9 items-center gap-1 text-sm text-amber-700">
          <Flag className="size-4" /> {`${l.owner.displayName} reported`}
        </span>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => setDialog("user")}>
          <Flag /> Report {l.owner.displayName}
        </Button>
      )}
      {/* Blocking hides their listings, this one included, so leave the page. */}
      <BlockButton userId={l.owner.id} name={l.owner.displayName} blocked={false} onChanged={(b) => b && onBlocked()} />
      {dialog === "listing" ? (
        <ReportListingDialog
          listingId={l.id}
          title={l.title}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            setDone((d) => ({ ...d, listing: true }));
          }}
        />
      ) : null}
      {dialog === "user" ? (
        <ReportUserDialog
          userId={l.owner.id}
          name={l.owner.displayName}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            setDone((d) => ({ ...d, user: true }));
          }}
        />
      ) : null}
    </div>
  );
}

function RequestForm({ listing: l }: { listing: Listing }) {
  const router = useRouter();
  const units = (
    [
      ["hourly", l.hourlyPaise, "Hourly"],
      ["daily", l.dailyPaise, "Daily"],
      ["weekend", l.weekendPaise, "Weekend"],
    ] as const
  ).filter(([, p]) => p);
  const [pricing, setPricing] = useState<PricingUnit>(units[0]?.[0] ?? "daily");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startMs = start ? new Date(zonedLocalToIso(start, l.timezone)).getTime() : NaN;
  const endMs = end ? new Date(zonedLocalToIso(end, l.timezone)).getTime() : NaN;
  const valid = !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs;
  const hours = valid ? (endMs - startMs) / 3_600_000 : 0;
  const unitPrice = units.find(([u]) => u === pricing)?.[1] ?? 0;
  const estimate = l.isFree
    ? valid
      ? 0
      : null
    : !valid || !unitPrice
      ? null
      : pricing === "hourly"
        ? Math.ceil(hours) * unitPrice
        : pricing === "daily"
          ? Math.ceil(hours / 24) * unitPrice
          : unitPrice; // weekend: flat, up to 72 h (ROUTES.md)

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return setError("The end has to be after the start.");
    if (hours > 30 * 24) return setError("Bookings can be at most 30 days.");
    if (!l.isFree && pricing === "weekend" && hours > 72) return setError("Weekend pricing covers up to 72 hours. Pick daily for longer.");
    setBusy(true);
    setError(null);
    try {
      const b = await createBooking({ listingId: l.id, startsAt: zonedLocalToIso(start, l.timezone), endsAt: zonedLocalToIso(end, l.timezone), ...(l.isFree ? {} : { pricing }) });
      router.push(`/bookings/${b.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 403 && err.message !== "blocked"
          ? `You can't borrow right now. Borrowing is paused while you owe an unpaid dispute award or your trust score is below 2.0.${err.message && err.message !== "request_failed" ? ` (${err.message})` : ""}`
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <PanelTitle>Request to {l.kind === "skill" ? "book" : "borrow"}</PanelTitle>
      <form onSubmit={submit} className="space-y-3">
        {l.isFree ? null : (
          <Field label="Pricing" htmlFor="pricing">
            <select id="pricing" className={selectClass} value={pricing} onChange={(e) => setPricing(e.target.value as PricingUnit)}>
              {units.map(([u, p, label]) => (
                <option key={u} value={u}>
                  {label}: {formatMoney(p, l.country)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="From (IST)" htmlFor="start">
          <Input id="start" type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="Until (IST)" htmlFor="end">
          <Input id="end" type="datetime-local" required value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        {estimate !== null ? (
          <div className="rounded-xl bg-zinc-50 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-fg-muted">{l.isFree ? "Fee" : "Estimated fee"}</span>
              {l.isFree ? <FreeBadge /> : <span className="font-medium">{formatMoney(estimate, l.country)}</span>}
            </div>
            {l.depositPaise ? (
              <div className="flex justify-between">
                <span className="text-fg-muted">Deposit</span>
                <span>{formatMoney(l.depositPaise, l.country)}</span>
              </div>
            ) : null}
            <p className="mt-1 text-xs text-fg-muted">
              {l.isFree
                ? l.depositPaise
                  ? `No rental fee. If your ${terms(l.country).community} takes a deposit, you pay the refundable deposit after the lender accepts.`
                  : "Nothing to pay. Once the lender accepts, just meet for the handover."
                : `The final amount is set when the lender accepts. You pay ${l.country === "US" ? "with your payment app" : "over UPI"} after that.`}
            </p>
          </div>
        ) : null}
        <ErrorText>{error}</ErrorText>
        <Button type="submit" className="w-full" disabled={busy || !valid}>
          {busy ? <Loader2 className="animate-spin" /> : null} Send request
        </Button>
      </form>
    </Panel>
  );
}

function Availability({ listingId, timezone }: { listingId: string; timezone: string }) {
  const busy = useAsync(() => {
    // Default window is now → +90 days.
    return getAvailability(listingId);
  }, `avail:${listingId}`);

  return (
    <Panel>
      <PanelTitle>
        <span className="flex items-center gap-2">
          <CalendarDays className="size-4" /> Booked in the next 90 days
        </span>
      </PanelTitle>
      {busy.error ? (
        <ErrorText>{errorMessage(busy.error)}</ErrorText>
      ) : !busy.data ? (
        <p className="text-sm text-fg-muted">Loading…</p>
      ) : busy.data.length === 0 ? (
        <p className="text-sm text-fg-muted">Free the whole time. Pick any slot.</p>
      ) : (
        <ul className="space-y-1 text-sm">
          {busy.data.map((r, i) => (
            <li key={i} className="rounded-lg bg-zinc-50 px-3 py-1.5">
              {formatRange(r.startsAt, r.endsAt, timezone)}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
