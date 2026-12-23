"use client";

import { Building2, LogOut, Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, getTokens, logout } from "@/lib/api";
import { SessionProvider, useMeLoader, useSession, useSignedIn } from "@/lib/session";
import { useOfferCount, useOfferPoller } from "@/lib/offers";
import { useAwaitingNominations, useNominationsPoller } from "@/lib/nominations";
import { useJoinRequestCounts, useJoinRequestsPoller } from "@/lib/joinRequests";
import { useUnread, useUnreadPoller } from "@/lib/unread";
import { cn } from "@/lib/utils";
import { Backdrop } from "./Backdrop";
import { LoadError, Loading, selectClass } from "./common";
import { VerifyEmailBanner } from "./VerifyEmailBanner";
import { Logo } from "./Wordmark";

/** /login that comes back here afterwards (deep links, e.g. from the mobile app). */
function loginUrl() {
  const here = window.location.pathname + window.location.search;
  return here === "/home" ? "/login" : `/login?next=${encodeURIComponent(here)}`;
}

/**
 * Gate on what renders, NOT a security boundary: every request carries a
 * bearer token the API validates. No middleware (see ../../CLAUDE.md).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const signedIn = useSignedIn();
  const me = useMeLoader(signedIn);

  // Read the token store directly: during hydration useSignedIn() still returns its
  // server snapshot (false), and redirecting on that sent every reload / emailed
  // deep link to /login although the tokens were there.
  useEffect(() => {
    const t = getTokens();
    if (t.access === null && t.refresh === null) router.replace(loginUrl());
  }, [signedIn, router]);

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) router.replace(loginUrl());
  }, [me.error, router]);

  if (!signedIn) return null;

  return (
    <div className="min-h-screen">
      <Backdrop />
      {me.data ? (
        <SessionProvider me={me.data} refresh={me.reload} setMe={me.setData}>
          <Header />
          <VerifyEmailBanner />
          <main className="mx-auto max-w-6xl px-4 py-6 sm:py-8">{children}</main>
        </SessionProvider>
      ) : (
        <main className="mx-auto max-w-6xl px-4 py-8">
          {me.error ? <LoadError error={me.error} onRetry={me.reload} /> : <Loading />}
        </main>
      )}
    </div>
  );
}

function Header() {
  const { user, memberships, approved, adminOf, active, setActiveSociety } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useUnreadPoller();
  const unread = useUnread()?.total ?? 0;
  useOfferPoller(approved.length > 0);
  const offers = useOfferCount();
  useNominationsPoller();
  const nominated = useAwaitingNominations().length > 0;
  useJoinRequestsPoller(adminOf.map((m) => m.societyId));
  const joinRequests = useJoinRequestCounts();
  const anyJoinRequests = adminOf.some((m) => (joinRequests[m.societyId] ?? 0) > 0);

  const links: { href: string; label: string; badge?: number; badgeLabel?: string; dot?: string }[] = [
    { href: "/home", label: "Home" },
    ...(approved.length
      ? [
          { href: "/listings", label: "Browse" },
          { href: "/wanted", label: "Wanted" },
          { href: "/bookings", label: "Bookings", badge: offers, badgeLabel: `${offers} settlement offer${offers === 1 ? "" : "s"} waiting` },
          { href: "/rewards", label: "Rewards" },
        ]
      : []),
    // Chats stay readable after a membership is revoked, so any membership (or
    // an unread message) is enough to show the inbox.
    ...(memberships.length || unread ? [{ href: "/messages", label: "Messages", badge: unread }] : []),
    // Green dot while a co-admin nomination waits for this user's answer.
    { href: "/profile", label: "Profile", ...(nominated ? { dot: "You've been nominated as a co-admin" } : {}) },
    ...adminOf.map((m) => {
      const pending = joinRequests[m.societyId] ?? 0;
      return {
        href: `/admin/${m.societyId}`,
        label: adminOf.length > 1 ? `Admin · ${m.societyName}` : "Society admin",
        // Residents waiting for approval (api/ROUTES.md "Join request notice").
        badge: pending,
        badgeLabel: `${pending} resident${pending === 1 ? "" : "s"} waiting for approval`,
      };
    }),
    ...(user.isPlatformAdmin ? [{ href: "/platform", label: "Platform" }] : []),
  ];

  async function signOut() {
    await logout().catch(() => undefined);
    router.replace("/login");
  }

  const nav = links.map((l) => (
    <Link
      key={l.href}
      href={l.href}
      onClick={() => setOpen(false)}
      className={cn(
        "rounded-full px-3 py-1.5 text-sm text-fg-muted hover:bg-zinc-100 hover:text-fg",
        pathname === l.href || (l.href !== "/home" && pathname.startsWith(l.href)) ? "bg-zinc-100 font-medium text-fg" : "",
      )}
    >
      {l.label}
      {l.badge ? (
        <span
          className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-accent-fg"
          aria-label={l.badgeLabel ?? `${l.badge} unread`}
          title={l.badgeLabel}
        >
          {l.badge > 99 ? "99+" : l.badge}
        </span>
      ) : null}
      {l.dot ? (
        <span className="relative ml-1.5 inline-flex size-2.5 align-middle" title={l.dot}>
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
          <span className="relative inline-flex size-2.5 rounded-full bg-accent" />
          <span className="sr-only">{l.dot}</span>
        </span>
      ) : null}
    </Link>
  ));

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Logo href="/home" />
        <nav className="hidden items-center gap-1 md:flex">{nav}</nav>
        <div className="flex items-center gap-2">
          {approved.length > 1 && active ? (
            <select
              aria-label="Society"
              className={cn(selectClass, "hidden h-9 w-44 md:flex")}
              value={active.societyId}
              onChange={(e) => setActiveSociety(e.target.value)}
            >
              {approved.map((m) => (
                <option key={m.id} value={m.societyId}>
                  {m.societyName}
                </option>
              ))}
            </select>
          ) : active ? (
            // Single society: a static chip so the active context is always clear.
            <span className="hidden max-w-44 items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-sm text-fg-muted md:inline-flex" title={`You're in ${active.societyName}`}>
              <Building2 className="size-4 shrink-0" />
              <span className="truncate">{active.societyName}</span>
            </span>
          ) : null}
          <button
            onClick={signOut}
            className="hidden items-center gap-1 rounded-full px-3 py-1.5 text-sm text-fg-muted hover:bg-zinc-100 hover:text-fg md:inline-flex"
          >
            <LogOut className="size-4" /> Sign out
          </button>
          <button className="relative rounded-full p-2 md:hidden" aria-label="Menu" onClick={() => setOpen((o) => !o)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
            {(nominated || anyJoinRequests) && !open ? (
              <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-accent ring-2 ring-white" aria-hidden />
            ) : null}
          </button>
        </div>
      </div>
      {open ? (
        <div className="border-t border-line px-4 py-3 md:hidden">
          <nav className="flex flex-col gap-1">{nav}</nav>
          {approved.length > 1 && active ? (
            <select
              aria-label="Society"
              className={cn(selectClass, "mt-2")}
              value={active.societyId}
              onChange={(e) => setActiveSociety(e.target.value)}
            >
              {approved.map((m) => (
                <option key={m.id} value={m.societyId}>
                  {m.societyName}
                </option>
              ))}
            </select>
          ) : active ? (
            <p className="mt-2 flex items-center gap-1.5 px-1 text-sm text-fg-muted">
              <Building2 className="size-4 shrink-0" /> {active.societyName}
            </p>
          ) : null}
          <button onClick={signOut} className="mt-2 inline-flex items-center gap-1 px-3 py-1.5 text-sm text-fg-muted">
            <LogOut className="size-4" /> Sign out
          </button>
        </div>
      ) : null}
    </header>
  );
}

/** For resident pages that need an approved membership: renders the next step otherwise. */
export function RequireApproved({ children }: { children: React.ReactNode }) {
  const { active, memberships } = useSession();
  if (active) return <>{children}</>;
  const pending = memberships.some((m) => m.status === "pending");
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-line bg-white p-6 text-center">
      <p className="font-medium">{pending ? "Your membership is waiting for approval" : "Join your society first"}</p>
      <p className="mt-1 text-sm text-fg-muted">
        {pending
          ? "Your society admin checks your proof against your flat. You'll be able to borrow and lend as soon as they approve."
          : "Listings and bookings are only visible to approved residents of the same society."}
      </p>
      <Link
        href={pending ? "/home" : "/onboarding"}
        className="mt-4 inline-flex h-10 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-fg"
      >
        {pending ? "See membership status" : "Join a society"}
      </Link>
    </div>
  );
}
