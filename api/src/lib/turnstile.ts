import { env } from "../env.js";

// Cloudflare Turnstile bot check (api/ROUTES.md "Bot protection").
//
// Optional, like the mailer: with no TURNSTILE_SECRET set the check is disabled
// and the gated endpoints behave exactly as before, so the app always boots and
// deploys. When a secret IS set, the request must carry a token that siteverify
// accepts, for the endpoint's own action, from one of TURNSTILE_HOSTNAMES. A
// missing/invalid token or a siteverify error then fails CLOSED (the point of a
// bot gate), so turn it on only once the web is deploying the widget
// (NEXT_PUBLIC_TURNSTILE_SITE_KEY). Each protected surface passes its own action
// ("signup", "join_society", "admin_request") so a token minted for one can't be
// replayed against another.

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export function turnstileEnabled(): boolean {
  return Boolean(env.TURNSTILE_SECRET);
}

function allowedHostnames(): Set<string> {
  return new Set(
    env.TURNSTILE_HOSTNAMES.split(",")
      .map((h) => h.trim())
      .filter(Boolean),
  );
}

/** True if the request may proceed. Disabled (no secret) always returns true. */
export async function verifyTurnstile(
  token: string | undefined,
  remoteIp: string,
  expectedAction: string,
  log: (msg: string) => void,
): Promise<boolean> {
  if (!turnstileEnabled()) return true;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  const hostnames = allowedHostnames();
  if (hostnames.size === 0) return false;
  try {
    const r = await fetch(SITEVERIFY, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: remoteIp }),
    });
    if (!r.ok) throw new Error(`siteverify ${r.status}`);
    const result = (await r.json()) as { success?: boolean; action?: string; hostname?: string };
    return (
      result.success === true &&
      result.action === expectedAction &&
      typeof result.hostname === "string" &&
      hostnames.has(result.hostname)
    );
  } catch (err) {
    log(`turnstile verify failed: ${String(err)}`);
    return false; // fail closed while enabled
  }
}
