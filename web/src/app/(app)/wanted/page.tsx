"use client";

import { Check, HandHeart, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RequireApproved } from "@/components/AppShell";
import { EmptyState, LoadError, Loading, PageHeader, selectClass } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCategories, listWanted } from "@/lib/api";
import { formatZoned } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { useSession, useZone } from "@/lib/session";
import type { ListingKind, Wanted, WantedStatus } from "@/lib/types";

export default function WantedPage() {
  return (
    <RequireApproved>
      <WantedBoard />
    </RequireApproved>
  );
}

function neededLine(w: Wanted, zone: string): string | null {
  if (!w.neededFrom && !w.neededUntil) return null;
  const f = w.neededFrom ? formatZoned(w.neededFrom, zone, { time: false }) : null;
  const u = w.neededUntil ? formatZoned(w.neededUntil, zone, { time: false }) : null;
  if (f && u) return `Needed ${f} – ${u}`;
  if (f) return `Needed from ${f}`;
  return `Needed by ${u}`;
}

function WantedBoard() {
  const { active } = useSession();
  const societyId = active!.societyId;
  const zone = useZone(societyId);
  const [kind, setKind] = useState<ListingKind | "">("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState<WantedStatus>("open");
  const [mine, setMine] = useState(false);

  const categories = useAsync(getCategories, "categories");
  const wanted = useAsync(
    () => listWanted({ societyId, kind, category, status, ...(mine ? { mine: "1" as const } : {}) }),
    `${societyId}|${kind}|${category}|${status}|${mine}`,
  );
  const cats = (categories.data ?? []).filter((c) => !kind || c.kind === kind);
  const catLabel = (key: string) => categories.data?.find((c) => c.key === key)?.label ?? key;
  const rows = wanted.data ?? [];
  const filtered = !!(kind || category || mine || status !== "open");

  return (
    <>
      <PageHeader
        title="Wanted"
        subtitle={`What neighbours in ${active!.societyName} are looking for. Have it? Offer yours.`}
        actions={
          <Link href="/wanted/new">
            <Button>
              <Plus /> Post a request
            </Button>
          </Link>
        }
      />

      <div className="mb-5 grid gap-2 sm:grid-cols-[auto_auto_auto_auto]">
        <select
          aria-label="Kind"
          className={selectClass}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as ListingKind | "");
            setCategory("");
          }}
        >
          <option value="">Items & skills</option>
          <option value="item">Items</option>
          <option value="skill">Skills</option>
        </select>
        <select aria-label="Category" className={selectClass} value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {cats.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
        <select aria-label="Status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as WantedStatus)}>
          <option value="open">Open</option>
          <option value="fulfilled">Fulfilled</option>
          <option value="closed">Closed</option>
        </select>
        <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Mine
        </label>
      </div>

      {wanted.error ? (
        <LoadError error={wanted.error} onRetry={wanted.reload} />
      ) : wanted.loading && !wanted.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<HandHeart />}
          title={filtered ? "Nothing matches those filters" : "No open requests yet"}
          body={
            filtered
              ? "Try a broader filter, or post what you're after."
              : "Can't find something to borrow? Post a request and let a neighbour who has it come to you."
          }
          action={
            <Link href="/wanted/new">
              <Button size="sm">
                <Plus /> Post a request
              </Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((w) => {
            const needed = neededLine(w, zone);
            return (
              <Link
                key={w.id}
                href={`/wanted/${w.id}`}
                className="group flex flex-col rounded-2xl border border-line bg-white p-4 shadow-sm transition hover:shadow-md"
              >
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant={w.kind === "skill" ? "info" : "muted"}>{w.kind === "skill" ? "Skill" : "Item"}</Badge>
                  <span className="text-xs text-fg-muted">{catLabel(w.category)}</span>
                  {w.status !== "open" ? <Badge variant={w.status === "fulfilled" ? "good" : "muted"}>{w.status}</Badge> : null}
                </div>
                <h2 className="font-medium text-fg group-hover:underline">{w.title}</h2>
                {w.description ? <p className="mt-1 line-clamp-2 text-sm text-fg-muted">{w.description}</p> : null}
                {needed ? <p className="mt-2 text-xs text-fg-muted">{needed}</p> : null}
                <div className="mt-3 flex items-center justify-between text-xs text-fg-muted">
                  <span>
                    {w.requester.displayName}
                    {w.requester.towerName || w.requester.flatNo ? ` · ${[w.requester.towerName, w.requester.flatNo].filter(Boolean).join(" ")}` : ""}
                  </span>
                  {w.iOffered ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Check className="size-3.5" /> Offered
                    </span>
                  ) : w.offerCount > 0 ? (
                    <span>
                      {w.offerCount} offer{w.offerCount === 1 ? "" : "s"}
                    </span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
