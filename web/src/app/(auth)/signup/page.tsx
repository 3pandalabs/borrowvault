"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorText, Field } from "@/components/common";
import { Turnstile, turnstileEnabled } from "@/components/Turnstile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, errorMessage, setTokens, signup } from "@/lib/api";
import { suggestEmail } from "@/lib/emailTypo";
import { DIAL_CODES, type DialCode, isValidNationalPhone, toE164 } from "@/lib/format";
import { useNextPath } from "@/lib/hooks";

export default function SignupPage() {
  const router = useRouter();
  const next = useNextPath();
  const [form, setForm] = useState({ displayName: "", email: "", phone: "", password: "" });
  const [dial, setDial] = useState<DialCode>("+91");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  // Bump to re-render a fresh Turnstile widget after a failed submit (tokens are single-use).
  const [widgetKey, setWidgetKey] = useState(0);
  // DPDP-style explicit consent. Client-side only: the signup API is unchanged.
  const [agreed, setAgreed] = useState(false);
  // Non-blocking typo guard (gmail.coma, gmial.com ...): a tap-to-fix hint only.
  const emailSuggestion = suggestEmail(form.email);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const national = form.phone.replace(/[\s-]/g, "");
    if (!isValidNationalPhone(dial, national)) {
      setError("Enter a valid mobile number for the selected country.");
      return;
    }
    if (turnstileEnabled && !token) {
      setError("Please complete the bot check below.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await signup({ ...form, phone: toE164(dial, national), turnstileToken: token ?? undefined });
      setTokens(res.accessToken, res.refreshToken);
      router.push(next ?? "/onboarding");
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 409
          ? "Couldn't create that account. Try signing in instead."
          : errorMessage(err),
      );
      // The token was spent; reset the widget for another try.
      setToken(null);
      setWidgetKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-lg font-semibold">Create your account</h1>
      <p className="mb-5 text-sm text-fg-muted">Next you&apos;ll pick your society and flat.</p>
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Your name" htmlFor="name" hint="Neighbours see this on your listings and bookings.">
          <Input id="name" required autoComplete="name" value={form.displayName} onChange={set("displayName")} />
        </Field>
        <Field label="Email" htmlFor="email" hint="We'll send a link to confirm it.">
          <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
          {emailSuggestion ? (
            <p className="mt-1.5 text-sm text-amber-800" role="status">
              Did you mean{" "}
              <button
                type="button"
                className="font-medium text-accent underline underline-offset-2"
                onClick={() => setForm((f) => ({ ...f, email: emailSuggestion }))}
              >
                {emailSuggestion}
              </button>
              ?
            </p>
          ) : null}
        </Field>
        <Field label="Mobile number" htmlFor="phone" hint="We may text you about a booking.">
          <div className="flex gap-2">
            <select
              aria-label="Country dial code"
              value={dial}
              onChange={(e) => setDial(e.target.value as DialCode)}
              className="h-10 shrink-0 rounded-lg border border-line bg-white px-2 text-sm focus:border-accent focus:outline-none"
            >
              {DIAL_CODES.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.label}
                </option>
              ))}
            </select>
            <Input id="phone" type="tel" required autoComplete="tel" inputMode="tel" className="flex-1" value={form.phone} onChange={set("phone")} />
          </div>
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 10 characters.">
          <Input
            id="password"
            type="password"
            required
            minLength={10}
            autoComplete="new-password"
            value={form.password}
            onChange={set("password")}
          />
        </Field>
        <label className="flex items-start gap-2 text-sm text-fg-muted">
          <input
            type="checkbox"
            required
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-1 size-4 shrink-0 accent-accent"
          />
          <span>
            I am 18 or older, and I agree to the{" "}
            <Link href="/terms" target="_blank" className="font-medium text-accent hover:underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" target="_blank" className="font-medium text-accent hover:underline">
              Privacy Policy
            </Link>
            , including the use of my data as described there.
          </span>
        </label>
        <Turnstile key={widgetKey} action="signup" onToken={setToken} />
        <ErrorText>{error}</ErrorText>
        <Button type="submit" className="w-full" disabled={busy || (turnstileEnabled && !token)}>
          {busy ? <Loader2 className="animate-spin" /> : null} Create account
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-fg-muted">
        Already have an account?{" "}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"} className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
