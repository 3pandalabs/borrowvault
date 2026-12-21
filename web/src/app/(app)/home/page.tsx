"use client";

import { Building2, CalendarClock, Clock, Package, Plus, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { BookingRow } from "@/components/bookings";
import { EmptyState, Loading, PageHeader, Panel, PanelTitle, TrustBadge } from "@/components/common";
import { FoundingMemberCard, foundingGraduated } from "@/components/FoundingMemberCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getFounding, listBookings, myAdminRequests } from "@/lib/api";
import { formatZoned } from "@/lib/format";
import { terms, loc } from "@/lib/terms";
import { useAsync } from "@/lib/hooks";
import { useSession } from "@/lib/session";

const STATUS_VARIANT = { pending: "warn", approved: "good", rejected: "bad", revoked: "muted" } as const;

export default function HomePage() {
  const { user, memberships, approved, adminOf, country } = useSession();
  const bookings = useAsync(() => listBookings(), approved.length ? "bookings" : null);
  const needsMe = (bookings.data ?? []).filter((b) => b.nextAction && !b.nextAction.startsWith("wait_"));

  // A founder of a still-young society gets the founding-member onboarding card
  // until enough neighbours have joined (gate keys on member count, not tier; see
  // FoundingMemberCard). isFounder (API) keeps it to the actual founder.
  const founderMembership = adminOf[0] ?? null;
  const founding = useAsync(
    () => getFounding(founderMembership!.societyId),
    founderMembership ? `founding:${founderMembership.societyId}` : null,
  );
  const showFounding = !!founding.data?.isFounder && !foundingGraduated(founding.data);

  // A founder whose new_society request is still under review has no society yet, so
  // greet them with a "founding X" holding card instead of the generic "join" prompt.
  // Only fetched for users with no approved society (the onboarding audience).
  const requests = useAsync(myAdminRequests, approved.length ? null : "my-admin-requests");
  const pendingSociety = requests.data?.find((r) => r.kind === "new_society" && r.status === "pending") ?? null;

  return (
    <>
      <PageHeader
        title={`Hi, ${user.displayName.split(" ")[0]}`}
        subtitle={<span className="inline-flex items-center gap-2">Your trust score <TrustBadge trust={user.trust} /></span>}
        actions={
          approved.length ? (
            <>
              <Link href="/listings">
                <Button variant="outline">
                  <Search /> Browse
                </Button>
              </Link>
              <Link href="/listings/new">
                <Button>
                  <Plus /> List something
                </Button>
              </Link>
            </>
          ) : null
        }
      />

      {!user.upiVpa && !(user.payRail && user.payHandle) && approved.length ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <span className="flex items-center gap-2">
            <Wallet className="size-4" /> Add your payout details before you lend. Borrowers pay you straight to it.
          </span>
          <Link href="/profile">
            <Button size="sm" variant="outline">
              Add payout details
            </Button>
          </Link>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {showFounding && founderMembership && founding.data ? (
            <FoundingMemberCard founding={founding.data} membership={founderMembership} />
          ) : null}
          {approved.length ? (
            <Panel>
              <PanelTitle aside={<Link href="/bookings" className="text-sm text-accent hover:underline">All bookings</Link>}>
                Needs your attention
              </PanelTitle>
              {bookings.loading && !bookings.data ? (
                <Loading />
              ) : needsMe.length ? (
                <div className="divide-y divide-line">
                  {needsMe.map((b) => (
                    <BookingRow key={b.id} booking={b} />
                  ))}
                </div>
              ) : (
                <EmptyState
                  icon={<CalendarClock />}
                  title="Nothing waiting on you"
                  body={loc("When a neighbour requests your item, or a booking needs your payment or review, it shows up here.")}
                  action={
                    <Link href="/listings">
                      <Button size="sm">Find something to borrow</Button>
                    </Link>
                  }
                />
              )}
            </Panel>
          ) : (
            <Panel>
              <PanelTitle>Get started</PanelTitle>
              {pendingSociety ? (
                <EmptyState
                  icon={<Clock />}
                  title={`You're founding ${pendingSociety.societyName}`}
                  body={`BorrowVault is verifying your ${terms(pendingSociety.proposedSociety?.country).community} — usually within a day. The moment it's live you'll be its admin, with an invite link and QR to bring your ${terms(pendingSociety.proposedSociety?.country).neighbours} in.`}
                  action={
                    <Link href="/admin-requests">
                      <Button size="sm">See my request</Button>
                    </Link>
                  }
                />
              ) : memberships.some((m) => m.status === "pending") ? (
                <EmptyState
                  icon={<Clock />}
                  title={loc("Waiting for your society admin")}
                  body={loc(
                    `They check your proof against your flat. Meanwhile, add your ${country === "US" ? "Venmo, Zelle, Cash App or PayPal handle" : "UPI ID"} so you can lend from day one.`,
                  )}
                  action={
                    <Link href="/profile">
                      <Button size="sm">Complete your profile</Button>
                    </Link>
                  }
                />
              ) : (
                <EmptyState
                  icon={<Building2 />}
                  title={loc("Join your society")}
                  body={loc("Find your society, pick your tower and flat, and upload a proof of residence.")}
                  action={
                    <>
                      <Link href="/onboarding">
                        <Button size="sm">{loc("Join a society")}</Button>
                      </Link>
                      <Link href="/societies/register">
                        <Button size="sm" variant="outline">
                          {loc("Register your society")}
                        </Button>
                      </Link>
                    </>
                  }
                />
              )}
            </Panel>
          )}
        </div>

        <Panel>
          <PanelTitle
            aside={
              <Link href="/onboarding" className="text-sm text-accent hover:underline">
                Join another
              </Link>
            }
          >
            {loc("Your societies")}
          </PanelTitle>
          {memberships.length ? (
            <ul className="space-y-3">
              {memberships.map((m) => (
                <li key={m.id} className="rounded-xl border border-line p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">{m.societyName}</p>
                      {m.societyTier === "pilot" ? (
                        <p className="text-xs text-fg-muted" title={`A new ${terms(m.country).community} on BorrowVault, with some limits until it is verified.`}>
                          Pilot {terms(m.country).community}
                        </p>
                      ) : null}
                      <p className="text-sm text-fg-muted">
                        {m.towerName} · {m.flatNo} · {m.occupancy}
                      </p>
                    </div>
                    <Badge variant={STATUS_VARIANT[m.status]}>{m.status}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-fg-muted">Requested {formatZoned(m.createdAt, m.timezone, { time: false })}</p>
                  {m.status === "rejected" || m.status === "revoked" ? (
                    <Link href="/onboarding" className="mt-2 inline-block text-sm text-accent hover:underline">
                      Apply again with a new proof
                    </Link>
                  ) : null}
                  {m.role === "society_admin" && m.status === "approved" ? (
                    <Link href={`/admin/${m.societyId}`} className="mt-2 inline-block text-sm text-accent hover:underline">
                      Open admin console
                    </Link>
                  ) : null}
                  {m.role !== "society_admin" && m.status === "approved" ? (
                    <Link
                      href={`/admin-requests/new?societyId=${m.societyId}`}
                      className="mt-2 block text-xs text-fg-muted hover:text-fg hover:underline"
                    >
                      Want to help run it? Become an admin
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={<Package />}
              title={loc("No societies yet")}
              action={
                <Link href="/onboarding">
                  <Button size="sm">{loc("Join a society")}</Button>
                </Link>
              }
            />
          )}
        </Panel>
      </div>
    </>
  );
}
