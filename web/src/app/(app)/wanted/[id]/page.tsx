"use client";

import { ArrowLeft, Check, HandHeart, Loader2, PackageSearch } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ErrorText, Field, LoadError, Loading, Panel, PanelTitle, selectClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { errorMessage, getWanted, listListings, offerWanted, setWantedStatus } from "@/lib/api";
import { formatZoned } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { categoryLabel } from "@/lib/listing";
import { useSession, useZone } from "@/lib/session";
import type { WantedDetail, WantedOffer, WantedStatus } from "@/lib/types";

export default function WantedDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const wanted = useAsync(() => getWanted(id), `wanted:${id}`);
  const zone = useZone(wanted.data?.societyId);

  if (wanted.error) return <LoadError error={wanted.error} onRetry={wanted.reload} />;
  if (!wanted.data) return <Loading />;
  const w = wanted.data;
  const isRequester = w.requester.id === user.id;
  const mine = w.offers.find((o) => o.ownerId === user.id) ?? null;

  const needed =
    w.neededFrom || w.neededUntil
      ? [w.neededFrom ? `from ${formatZoned(w.neededFrom, zone, { time: false })}` : null, w.neededUntil ? `until ${formatZoned(w.neededUntil, zone, { time: false })}` : null]
          .filter(Boolean)
          .join(" ")
      : null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/wanted" className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
        <ArrowLeft className="size-4" /> All requests
      </Link>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={w.kind === "skill" ? "info" : "muted"}>{w.kind === "skill" ? "Skill" : "Item"}</Badge>
          <span className="text-sm text-fg-muted">{categoryLabel(w.category)}</span>
          {w.status !== "open" ? <Badge variant={w.status === "fulfilled" ? "good" : "muted"}>{w.status}</Badge> : null}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{w.title}</h1>
        {w.description ? <p className="whitespace-pre-wrap text-fg">{w.description}</p> : null}
        {needed ? <p className="text-sm text-fg-muted">Needed {needed}</p> : null}
        <div className="border-t border-line pt-3 text-sm text-fg-muted">
          Posted by {isRequester ? "you" : w.requester.displayName}
          {w.requester.towerName || w.requester.flatNo ? ` · ${[w.requester.towerName, w.requester.flatNo].filter(Boolean).join(" ")}` : ""}
        </div>
      </Panel>

      {isRequester ? (
        <RequesterPanel w={w} onChange={wanted.reload} zone={zone} />
      ) : (
        <OfferPanel w={w} mine={mine} onOffered={wanted.reload} />
      )}
    </div>
  );
}

function RequesterPanel({ w, onChange, zone }: { w: WantedDetail; onChange: () => void; zone: string }) {
  const [busy, setBusy] = useState<WantedStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function change(status: WantedStatus) {
    setBusy(status);
    setError(null);
    try {
      await setWantedStatus(w.id, status);
      onChange();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Panel>
        <PanelTitle>Status</PanelTitle>
        <p className="mb-3 text-sm text-fg-muted">
          {w.status === "open"
            ? "Your request is open. Mark it fulfilled once a neighbour sorts you out, or close it if you no longer need it."
            : `This request is ${w.status}. Reopen it to let neighbours offer again.`}
        </p>
        <div className="flex flex-wrap gap-2">
          {w.status !== "open" ? (
            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => change("open")}>
              Reopen
            </Button>
          ) : (
            <>
              <Button size="sm" disabled={busy !== null} onClick={() => change("fulfilled")}>
                {busy === "fulfilled" ? <Loader2 className="animate-spin" /> : <Check />} Mark fulfilled
              </Button>
              <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => change("closed")}>
                Close request
              </Button>
            </>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </Panel>

      <Panel>
        <PanelTitle>Offers ({w.offers.length})</PanelTitle>
        {w.offers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-sm text-fg-muted">
            No offers yet. Neighbours who list in this category were notified when you posted.
          </p>
        ) : (
          <ul className="space-y-3">
            {w.offers.map((o) => (
              <OfferRow key={o.id} o={o} zone={zone} />
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function OfferRow({ o, zone }: { o: WantedOffer; zone: string }) {
  return (
    <li className="rounded-xl border border-line p-3">
      <div className="flex items-center justify-between">
        <span className="font-medium text-fg">{o.displayName}</span>
        <span className="text-xs text-fg-muted">{formatZoned(o.createdAt, zone)}</span>
      </div>
      {o.message ? <p className="mt-1 whitespace-pre-wrap text-sm text-fg">{o.message}</p> : null}
      {o.listingId ? (
        <Link href={`/listings/${o.listingId}`} className="mt-2 inline-flex items-center gap-1 text-sm text-accent hover:underline">
          <PackageSearch className="size-4" /> View their listing
        </Link>
      ) : null}
    </li>
  );
}

function OfferPanel({ w, mine, onOffered }: { w: WantedDetail; mine: WantedOffer | null; onOffered: () => void }) {
  const myListings = useAsync(() => listListings({ ownerId: "me" }), "me-listings");
  const [listingId, setListingId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (mine) {
    return (
      <Panel>
        <PanelTitle>Your offer</PanelTitle>
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <Check className="size-4 shrink-0" />
          <span>
            You&apos;ve offered to help.{mine.message ? ` “${mine.message}”` : ""}
            {mine.listingId ? (
              <>
                {" "}
                <Link href={`/listings/${mine.listingId}`} className="underline">
                  Your listing
                </Link>
              </>
            ) : null}
          </span>
        </div>
      </Panel>
    );
  }

  if (w.status !== "open") {
    return (
      <Panel>
        <p className="text-sm text-fg-muted">This request is {w.status}, so it is no longer taking offers.</p>
      </Panel>
    );
  }

  const active = (myListings.data ?? []).filter((l) => l.societyId === w.societyId && l.status === "active");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!listingId && !message.trim()) return setError("Pick one of your listings or add a message.");
    setBusy(true);
    try {
      await offerWanted(w.id, { ...(listingId ? { listingId } : {}), message: message.trim() });
      onOffered();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel>
      <PanelTitle>Offer to help</PanelTitle>
      <p className="mb-3 text-sm text-fg-muted">Link one of your active listings, add a note, or both. {w.requester.displayName} gets notified.</p>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Your listing (optional)" htmlFor="listing" hint={active.length === 0 ? "You have no active listings in this society — a message still works." : undefined}>
          <select id="listing" className={selectClass} value={listingId} onChange={(e) => setListingId(e.target.value)} disabled={active.length === 0}>
            <option value="">No listing — just a message</option>
            {active.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Message" htmlFor="msg">
          <Textarea id="msg" rows={3} maxLength={500} placeholder="Happy to lend mine this weekend — knock on B-402." value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <ErrorText>{error}</ErrorText>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <HandHeart />} Send offer
        </Button>
      </form>
    </Panel>
  );
}
