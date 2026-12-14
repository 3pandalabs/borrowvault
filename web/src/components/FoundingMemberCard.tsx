"use client";

import { Check, Copy, Crown, Loader2, Package, Plus, Share2, Users } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Panel, PanelTitle } from "@/components/common";
import { Button } from "@/components/ui/button";
import { createInviteCode } from "@/lib/api";
import { SITE_URL } from "@/lib/site";
import { terms } from "@/lib/terms";
import type { Founding, Membership } from "@/lib/types";

// How many members (founder included) we cheer the founder towards. Purely a
// motivating goal — nothing in the app gates on it (borrowing works from member 1).
const GOAL = 5;

/**
 * The community has enough neighbours that the founder no longer needs the
 * bootstrapping nudge → the parent stops rendering this card. Keyed on member
 * count (not tier), so any still-young community a founder started qualifies,
 * and it retires on its own once the society fills out. Listing a few things
 * stays a checklist item but doesn't keep the card alive forever.
 */
export function foundingGraduated(f: Founding): boolean {
  return f.memberCount >= GOAL;
}

/**
 * The founding-member home card. Turns a founder's empty-community moment into a
 * short to-do: invite neighbours (share link + QR) and list a few things. The
 * "founding member" framing is cosmetic (see api societies.created_by).
 */
export function FoundingMemberCard({ founding, membership }: { founding: Founding; membership: Membership }) {
  const t = terms(membership.country);
  const [code, setCode] = useState<string | null>(founding.inviteCode);
  const [minting, setMinting] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl = code ? `${SITE_URL}/join/${code}` : `${SITE_URL}/signup`;
  const shareText = `Join our ${t.community} on BorrowVault — borrow and lend with verified neighbours.${code ? ` Invite code ${code}.` : ""}`;

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(shareUrl, { margin: 1, width: 220 }).then(
      (url) => alive && setQr(url),
      () => alive && setQr(null),
    );
    return () => {
      alive = false;
    };
  }, [shareUrl]);

  async function mint() {
    if (!founding.towerId) return;
    setMinting(true);
    try {
      const c = await createInviteCode(membership.societyId, founding.towerId);
      setCode(c.code);
    } catch {
      /* leave the signup-link fallback in place */
    } finally {
      setMinting(false);
    }
  }

  function share() {
    const data = { title: "Join us on BorrowVault", text: shareText, url: shareUrl };
    if (typeof navigator !== "undefined" && navigator.share) {
      navigator.share(data).catch(() => undefined);
    } else {
      copy();
    }
  }
  function copy() {
    navigator.clipboard?.writeText(`${shareText} ${shareUrl}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }, () => undefined);
  }

  const joined = Math.min(founding.memberCount, GOAL);
  const pct = Math.round((joined / GOAL) * 100);
  const invitedDone = founding.memberCount >= GOAL;
  const listedDone = founding.myListingCount >= 3;

  return (
    <Panel className="border-accent/40 bg-emerald-50/40">
      <PanelTitle>
        <span className="inline-flex items-center gap-2">
          <Crown className="size-4 text-accent" /> Founding member of {membership.societyName}
        </span>
      </PanelTitle>
      <p className="-mt-1 mb-4 text-sm text-fg-muted">
        {`You started this ${t.community} on BorrowVault. Invite your ${t.neighbours} and list a few things, and it'll come alive.`}
      </p>

      {/* Progress towards a small founding circle */}
      <div className="mb-5">
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-1.5 text-fg-muted">
            <Users className="size-4" /> {t.neighbours} joined
          </span>
          <span className="font-medium">
            {founding.memberCount} of {GOAL}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {/* Invite tool: share link + QR */}
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 sm:flex-row sm:items-center">
        <div className="hidden shrink-0 sm:block">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element -- generated data URL
            <img src={qr} alt="QR code to join" width={132} height={132} className="rounded-lg border border-line" />
          ) : (
            <div className="size-[132px] animate-pulse rounded-lg bg-zinc-100" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-medium">Invite your {t.neighbours}</p>
          <p className="break-all rounded-md border border-line bg-zinc-50 px-3 py-2 text-xs text-fg-muted">{shareUrl}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={share}>
              <Share2 /> Share invite
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={copy}>
              <Copy /> {copied ? "Copied" : "Copy link"}
            </Button>
            {!code && founding.towerId ? (
              <Button type="button" size="sm" variant="outline" onClick={mint} disabled={minting}>
                {minting ? <Loader2 className="animate-spin" /> : null} Get invite code
              </Button>
            ) : null}
          </div>
          {code ? (
            <p className="text-xs text-fg-muted">
              Share this in your {t.community} WhatsApp group. Code <span className="font-mono text-fg">{code}</span>.
            </p>
          ) : (
            <p className="text-xs text-fg-muted">Neighbours create an account, then ask to join your {t.community}.</p>
          )}
        </div>
      </div>

      {/* The founding checklist */}
      <ul className="mt-4 space-y-2">
        <ChecklistRow done={invitedDone} label={`Invite your ${t.neighbours}`} />
        <ChecklistRow
          done={listedDone}
          label={`List 3 things you'd lend (${Math.min(founding.myListingCount, 3)}/3)`}
          action={
            listedDone ? null : (
              <Link href="/listings/new">
                <Button size="sm" variant="outline">
                  <Plus /> List something
                </Button>
              </Link>
            )
          }
          icon={<Package className="size-4" />}
        />
      </ul>
    </Panel>
  );
}

function ChecklistRow({
  done,
  label,
  action,
  icon,
}: {
  done: boolean;
  label: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
      <span className={`inline-flex items-center gap-2 text-sm ${done ? "text-fg-muted line-through" : ""}`}>
        <span
          className={`inline-flex size-5 items-center justify-center rounded-full ${done ? "bg-accent text-accent-fg" : "border border-line text-fg-muted"}`}
        >
          {done ? <Check className="size-3.5" /> : icon}
        </span>
        {label}
      </span>
      {done ? null : action}
    </li>
  );
}
