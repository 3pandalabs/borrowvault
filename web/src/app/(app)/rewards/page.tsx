"use client";

import { Award, HandHeart, PackagePlus, Repeat, Star, Trophy } from "lucide-react";
import { RequireApproved } from "@/components/AppShell";
import { LoadError, Loading, PageHeader, Panel, PanelTitle } from "@/components/common";
import { getLeaderboard, getMyPoints } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { useSession } from "@/lib/session";
import type { PointReason } from "@/lib/types";

export default function RewardsPage() {
  return (
    <RequireApproved>
      <Rewards />
    </RequireApproved>
  );
}

const REASONS: { key: PointReason; label: string; icon: typeof Star; hint: string }[] = [
  { key: "lent", label: "Lent to a neighbour", icon: HandHeart, hint: "+25 each completed lend" },
  { key: "five_star", label: "5-star ratings", icon: Star, hint: "+15 each" },
  { key: "listing_created", label: "Things listed", icon: PackagePlus, hint: "+10 each" },
  { key: "borrowed", label: "Borrowed", icon: Repeat, hint: "+10 each completed borrow" },
];

function Rewards() {
  const { active } = useSession();
  const societyId = active!.societyId;
  const points = useAsync(getMyPoints, "my-points");
  const board = useAsync(() => getLeaderboard(societyId), `leaderboard:${societyId}`);

  const header = <PageHeader title="Rewards" subtitle={`Points for the things that keep ${active!.societyName} sharing. Not money — just bragging rights.`} />;
  if (points.error) return (<>{header}<LoadError error={points.error} onRetry={points.reload} /></>);
  const p = points.data;
  if (!p) return (<>{header}<Loading /></>);

  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          <Panel className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <Award className="size-6" />
              </span>
              <div>
                <p className="text-3xl font-semibold tabular-nums text-fg">{p.total}</p>
                <p className="text-sm text-fg-muted">points earned, all societies</p>
              </div>
            </div>
            <ul className="divide-y divide-line">
              {REASONS.map(({ key, label, icon: Icon, hint }) => (
                <li key={key} className="flex items-center gap-3 py-2.5">
                  <Icon className="size-4 text-fg-muted" />
                  <span className="flex-1 text-sm text-fg">{label}</span>
                  <span className="text-xs text-fg-muted">{hint}</span>
                  <span className="w-12 text-right font-medium tabular-nums text-fg">{p.breakdown[key] ?? 0}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-fg-muted">
              Earn more by listing what you own, lending it out, and keeping your returns on time — neighbours rate you, and 5-star
              ratings count.
            </p>
          </Panel>

          <Panel className="space-y-3">
            <PanelTitle aside={<Trophy className="size-4 text-amber-500" />}>{active!.societyName} leaderboard</PanelTitle>
            {board.error ? (
              <LoadError error={board.error} onRetry={board.reload} />
            ) : !board.data ? (
              <Loading />
            ) : board.data.entries.length === 0 ? (
              <p className="rounded-xl border border-dashed border-zinc-300 p-4 text-center text-sm text-fg-muted">
                No points earned here yet. List something and be the first on the board.
              </p>
            ) : (
              <>
                <ol className="space-y-1.5">
                  {board.data.entries.map((e) => (
                    <li
                      key={e.userId}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm ${e.isMe ? "bg-emerald-50 ring-1 ring-emerald-200" : ""}`}
                    >
                      <span className={`w-6 text-center font-semibold tabular-nums ${e.rank <= 3 ? "text-amber-600" : "text-fg-muted"}`}>{e.rank}</span>
                      <span className="flex-1 truncate">
                        <span className="font-medium text-fg">{e.isMe ? "You" : e.displayName}</span>
                        {e.towerName || e.flatNo ? <span className="text-fg-muted"> · {[e.towerName, e.flatNo].filter(Boolean).join(" ")}</span> : null}
                      </span>
                      <span className="font-medium tabular-nums text-fg">{e.points}</span>
                    </li>
                  ))}
                </ol>
                {board.data.me.rank && !board.data.entries.some((e) => e.isMe) ? (
                  <p className="border-t border-line pt-2 text-center text-xs text-fg-muted">
                    You&apos;re #{board.data.me.rank} with {board.data.me.points} points here.
                  </p>
                ) : null}
              </>
            )}
          </Panel>
      </div>
    </>
  );
}
