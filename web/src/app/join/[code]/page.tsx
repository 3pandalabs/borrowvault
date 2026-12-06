"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { API_URL } from "@/lib/api";

type Invite = { name: string; city: string; towers: { id: string; name: string }[] };

// Public invite landing (api/ROUTES.md "Invite landing"): society name only, no resident data.
export default function JoinPage() {
  const { code } = useParams<{ code: string }>();
  const clean = String(code ?? "").toUpperCase();
  const [state, setState] = useState<{ kind: "loading" } | { kind: "bad" } | { kind: "ok"; invite: Invite }>({ kind: "loading" });

  useEffect(() => {
    let live = true;
    fetch(`${API_URL}/societies/invite/${encodeURIComponent(clean)}`)
      .then(async (r) => (r.ok ? ((await r.json()) as Invite) : null))
      .then((invite) => live && setState(invite ? { kind: "ok", invite } : { kind: "bad" }))
      .catch(() => live && setState({ kind: "bad" }));
    return () => {
      live = false;
    };
  }, [clean]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4 py-10">
      {state.kind === "loading" ? <p className="text-sm text-fg-muted">Checking your invite...</p> : null}
      {state.kind === "bad" ? (
        <>
          <h1 className="text-lg font-semibold">This invite link isn&apos;t valid</h1>
          <p className="text-sm text-fg-muted">It may have expired. Ask your society admin for a new one.</p>
        </>
      ) : null}
      {state.kind === "ok" ? (
        <>
          <h1 className="text-lg font-semibold">Join {state.invite.name}</h1>
          <p className="text-sm text-fg-muted">
            Borrow and lend with verified neighbours{state.invite.city ? ` in ${state.invite.city}` : ""}. Create your account, then enter this invite
            code when you ask to join:
          </p>
          <p className="rounded-md border px-3 py-2 text-center font-mono text-lg tracking-widest">{clean}</p>
          <Link href="/signup" className="rounded-md bg-accent px-4 py-2 text-center text-sm font-medium text-accent-fg">
            Create account
          </Link>
          <p className="text-center text-sm text-fg-muted">
            Already have one? <Link href="/login" className="underline">Sign in</Link>
          </p>
        </>
      ) : null}
    </main>
  );
}
