"use client";

import { ImageOff, PackageSearch, Play, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RequireApproved } from "@/components/AppShell";
import { EmptyState, FreeBadge, LoadError, Loading, PageHeader, selectClass, TrustBadge } from "@/components/common";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getCategories, listListings } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { useAsync } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import { priceLine } from "@/lib/listing";
import type { ListingKind } from "@/lib/types";

export default function ListingsPage() {
  return (
    <RequireApproved>
      <Browse />
    </RequireApproved>
  );
}

function Browse() {
  const { active } = useSession();
  const societyId = active!.societyId;
  const [kind, setKind] = useState<ListingKind | "">("");
  const [category, setCategory] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(false);
  const [mineStatus, setMineStatus] = useState<"" | "active" | "paused" | "archived">("");
  const [onlyFree, setOnlyFree] = useState(false);

  const categories = useAsync(getCategories, "categories");
  const free = onlyFree ? ("1" as const) : undefined;
  const listings = useAsync(
    // "Mine" = my own listings across all my societies, any status (ownerId=me).
    () => (mine ? listListings({ ownerId: "me", kind, category, q, free }) : listListings({ societyId, kind, category, q, free })),
    `${mine ? "me" : societyId}|${kind}|${category}|${q}|${onlyFree}`,
  );
  const cats = (categories.data ?? []).filter((c) => !kind || c.kind === kind);
  const catLabel = (key: string) => categories.data?.find((c) => c.key === key)?.label ?? key;
  // In "Mine", let owners narrow to a status (the API returns all statuses for ownerId=me).
  const rows = (listings.data ?? []).filter((l) => !mine || !mineStatus || l.status === mineStatus);
  const filtered = !!(kind || category || q || mine || onlyFree || mineStatus);

  return (
    <>
      <PageHeader
        title="Browse"
        subtitle={`Things and skills offered by verified neighbours in ${active!.societyName}${active!.societyTier === "pilot" ? " · Pilot society" : ""}`}
        actions={
          <Link href="/listings/new">
            <Button>
              <Plus /> List something
            </Button>
          </Link>
        }
      />

      <div className="mb-5 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto_auto]">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQ(qInput.trim());
          }}
        >
          <Input placeholder="Search drills, strollers, tutoring…" value={qInput} onChange={(e) => setQInput(e.target.value)} />
          <Button type="submit" variant="dark" size="icon" aria-label="Search">
            <Search />
          </Button>
        </form>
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
        <label className="flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Mine
        </label>
        {mine ? (
          <select aria-label="Status" className={selectClass} value={mineStatus} onChange={(e) => setMineStatus(e.target.value as typeof mineStatus)}>
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="archived">Archived</option>
          </select>
        ) : (
          <label
            className={`flex h-10 items-center gap-2 rounded-lg border px-3 text-sm ${onlyFree ? "border-emerald-500 bg-emerald-50 font-medium text-emerald-800" : "border-slate-300 bg-white"}`}
          >
            <input type="checkbox" checked={onlyFree} onChange={(e) => setOnlyFree(e.target.checked)} /> Free
          </label>
        )}
      </div>

      {listings.error ? (
        <LoadError error={listings.error} onRetry={listings.reload} />
      ) : listings.loading && !listings.data ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<PackageSearch />}
          title={filtered ? "Nothing matches those filters" : "No listings in your society yet"}
          body={
            filtered
              ? "Try a broader search, or be the one who lists it."
              : "Be the first. The drill in your cupboard is what your neighbour is about to buy."
          }
          action={
            <>
              {filtered ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setKind("");
                    setCategory("");
                    setQ("");
                    setQInput("");
                    setMine(false);
                    setMineStatus("");
                    setOnlyFree(false);
                  }}
                >
                  Clear filters
                </Button>
              ) : null}
              <Link href="/listings/new">
                <Button size="sm">
                  <Plus /> List something
                </Button>
              </Link>
            </>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((l) => (
            <Link
              key={l.id}
              href={`/listings/${l.id}`}
              className={`group overflow-hidden rounded-2xl border bg-white shadow-sm transition hover:shadow-md ${l.isFree ? "border-emerald-400 ring-1 ring-emerald-400" : "border-line"}`}
            >
              <div className="relative flex aspect-[4/3] items-center justify-center bg-zinc-100">
                {l.isFree ? <FreeBadge large className="absolute left-3 top-3" /> : null}
                {l.hasVideo ? (
                  <span className="absolute right-3 top-3 z-10 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-xs font-medium text-white">
                    <Play className="size-3 fill-current" /> Video
                  </span>
                ) : null}
                {l.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned URL, see next.config.ts
                  <img src={l.coverUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <ImageOff className="size-8 text-zinc-300" />
                )}
              </div>
              <div className="p-4">
                <div className="mb-1 flex items-center gap-2">
                  <Badge variant={l.kind === "skill" ? "info" : "muted"}>{l.kind === "skill" ? "Skill" : "Item"}</Badge>
                  <span className="truncate text-xs text-fg-muted">{catLabel(l.category)}</span>
                  {l.status === "removed" ? <Badge variant="bad">Removed</Badge> : l.status !== "active" ? <Badge variant="warn">{l.status}</Badge> : null}
                </div>
                <p className="font-medium group-hover:text-accent">{l.title}</p>
                {l.isFree ? (
                  <p className="mt-1 text-sm font-semibold text-emerald-700">{l.kind === "skill" ? "Offered for free" : "Free to borrow"}</p>
                ) : (
                  <p className="mt-1 text-sm text-fg">{priceLine(l)}</p>
                )}
                {l.depositPaise ? <p className="text-xs text-fg-muted">Deposit {formatMoney(l.depositPaise, l.country)}</p> : null}
                {!mine ? (
                  <p className="mt-2 flex items-center gap-2 text-xs text-fg-muted">
                    {l.owner.displayName}
                    {` · ${l.owner.towerName}-${l.owner.flatNo}`}
                    <TrustBadge trust={l.owner.trust} compact />
                  </p>
                ) : null}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
