"use client";

import { useEffect, useRef } from "react";

// Cloudflare Turnstile widget. Optional: with no NEXT_PUBLIC_TURNSTILE_SITE_KEY
// baked in, it renders nothing and `turnstileEnabled` is false, so the form
// works exactly as before. The sitekey is a per-widget, domain-bound public
// value (safe to ship in the bundle); the secret lives only on the API.

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const turnstileEnabled = Boolean(SITE_KEY);

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js";

/**
 * Renders the widget and reports the token (or null on error/expiry). Give it a
 * changing `key` to force a fresh challenge after a failed submit — Turnstile
 * tokens are single-use.
 */
export function Turnstile({ action, onToken }: { action: string; onToken: (token: string | null) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY) return;
    let cancelled = false;
    const el = ref.current;

    const render = () => {
      if (cancelled || !el || !window.turnstile || widgetId.current) return;
      widgetId.current = window.turnstile.render(el, {
        sitekey: SITE_KEY,
        action,
        callback: (t: string) => onToken(t),
        "error-callback": () => onToken(null),
        "expired-callback": () => onToken(null),
      });
    };

    if (window.turnstile) {
      render();
    } else {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
      if (existing) {
        existing.addEventListener("load", render, { once: true });
      } else {
        const s = document.createElement("script");
        s.src = SCRIPT_SRC;
        s.async = true;
        s.defer = true;
        s.addEventListener("load", render, { once: true });
        document.head.appendChild(s);
      }
    }

    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetId.current);
        } catch {
          // widget already gone
        }
        widgetId.current = null;
      }
    };
  }, [action, onToken]);

  if (!SITE_KEY) return null;
  return <div ref={ref} className="cf-turnstile" />;
}
