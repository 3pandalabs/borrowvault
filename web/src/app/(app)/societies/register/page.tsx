"use client";

import { AlertTriangle, Clock, Crosshair, Loader2, MapPin } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  DocPicker,
  type DocSlot,
  emptySlot,
  lengthError,
  mapsUrl,
  PilotLimits,
  uploadDocs,
} from "@/components/adminRequests";
import { ErrorText, Field, Loading, PageHeader, Panel } from "@/components/common";
import { Turnstile, turnstileEnabled } from "@/components/Turnstile";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { ApiError, createAdminRequest, errorMessage, myAdminRequests, tryGeo } from "@/lib/api";
import { postalMeta, statesFor } from "@/lib/geoData";
import { useAsync } from "@/lib/hooks";
import { lookupPostal } from "@/lib/postal";
import { terms } from "@/lib/terms";
import type { Country, Occupancy, SocietyMatch } from "@/lib/types";

/** The duplicate-society soft block (api lib/societyDuplicates.ts): matches ride on the 409 body. */
function duplicateMatches(err: unknown): SocietyMatch[] | null {
  if (err instanceof ApiError && err.message === "duplicate_society" && Array.isArray(err.body?.matches)) {
    return err.body!.matches as SocietyMatch[];
  }
  return null;
}

type Docs = { idProofKey: DocSlot; residenceProofKey: DocSlot };

const EMPTY = {
  societyName: "",
  state: "",
  postalCode: "",
  city: "",
  address: "",
  lat: "",
  lng: "",
  radius: "300",
  towerName: "",
  flatNo: "",
  committeeRole: "",
  statement: "",
};

export default function RegisterSocietyPage() {
  const router = useRouter();
  const mine = useAsync(myAdminRequests, "admin-requests-mine");
  const [form, setForm] = useState(EMPTY);
  const [country, setCountry] = useState<Country>("IN");
  const t = terms(country);
  const [occupancy, setOccupancy] = useState<Occupancy>("owner");
  const [docs, setDocs] = useState<Docs>({ idProofKey: emptySlot, residenceProofKey: emptySlot });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState<"upload" | "send" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Set when the server flags a likely-duplicate society; the user then joins it or registers anyway.
  const [dupMatches, setDupMatches] = useState<SocietyMatch[] | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoNote, setGeoNote] = useState<string | null>(null);
  const [postalBusy, setPostalBusy] = useState(false);
  const [postalNote, setPostalNote] = useState<string | null>(null);
  const pmeta = postalMeta(country);

  // ZIP/PIN → city + state via a free postal lookup (lib/postal.ts, provider seam).
  // A hit also proves the code is real; a miss flags it so fake codes don't pass.
  async function onPostalBlur() {
    const code = form.postalCode.trim();
    if (!code) return;
    if (!pmeta.re.test(code)) {
      setPostalNote(`Enter a valid ${pmeta.label.toLowerCase()}.`);
      return;
    }
    setPostalBusy(true);
    setPostalNote(null);
    const r = await lookupPostal(country, code);
    setPostalBusy(false);
    if (!r) {
      setPostalNote(`We couldn't find that ${pmeta.label.toLowerCase()}. Check it, or type your city and state manually.`);
      return;
    }
    setForm((f) => ({ ...f, city: f.city.trim() || r.city, state: r.state }));
    setPostalNote(`Found: ${r.city}, ${r.state}`);
  }

  const set =
    (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));
  const setDoc = (k: keyof Docs) => (s: DocSlot) => setDocs((d) => ({ ...d, [k]: s }));

  const lat = Number(form.lat);
  const lng = Number(form.lng);
  const radius = Number(form.radius);
  const latErr = form.lat.trim() && (Number.isNaN(lat) || lat < -90 || lat > 90) ? "Latitude must be between -90 and 90." : null;
  const lngErr =
    form.lng.trim() && (Number.isNaN(lng) || lng < -180 || lng > 180) ? "Longitude must be between -180 and 180." : null;
  const radiusErr =
    form.radius.trim() && (!Number.isInteger(radius) || radius < 50 || radius > 5000) ? "Whole metres, 50 to 5,000." : null;
  const errs = {
    societyName: lengthError(`${t.communityCap} name`, form.societyName, 2, 120),
    city: lengthError("City", form.city, 2, 80),
    address: lengthError("Address", form.address, 5, 500),
    towerName: lengthError("Tower / block", form.towerName, 1, 60),
    flatNo: lengthError("Flat number", form.flatNo, 1, 20),
    committeeRole: lengthError("Role", form.committeeRole, 2, 60),
    statement: lengthError("Note", form.statement, 0, 1000),
  };
  const required = (v: string) => (tried && !v.trim() ? "Required." : null);
  const coordsOk = !!form.lat.trim() && !!form.lng.trim() && !latErr && !lngErr;

  const pending = mine.data?.find((r) => r.kind === "new_society" && r.status === "pending");

  async function useMyLocation() {
    setGeoBusy(true);
    setGeoNote(null);
    const g = await tryGeo();
    setGeoBusy(false);
    if (!g) {
      setGeoNote("Couldn't get your location. Allow location access in your browser and try again.");
      return;
    }
    setForm((f) => ({ ...f, lat: g.lat.toFixed(6), lng: g.lng.toFixed(6) }));
    setGeoNote(`Location captured (accurate to about ${g.accuracyM} m). Check it on Google Maps: it should be inside the complex.`);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    setError(null);
    setDupMatches(null);
    const missingText = (
      ["societyName", "state", "postalCode", "city", "address", "lat", "lng", "radius", "towerName", "flatNo", "committeeRole"] as const
    ).some((k) => !form[k].trim());
    const missingDoc = Object.values(docs).some((d) => !d.file);
    if (!pmeta.re.test(form.postalCode.trim())) {
      setPostalNote(`Enter a valid ${pmeta.label.toLowerCase()}.`);
      setError("Fix the highlighted fields first.");
      return;
    }
    if (missingText || missingDoc || !coordsOk || latErr || lngErr || radiusErr || Object.values(errs).some(Boolean)) {
      setError("Fix the highlighted fields first.");
      return;
    }
    if (turnstileEnabled && !token) {
      setError("Please complete the bot check below.");
      return;
    }
    await send(false);
  }

  // `confirmDuplicate` is set once the user has seen the duplicate warning and
  // chosen to register anyway. The uploaded docs are reused across both passes.
  async function send(confirmDuplicate: boolean) {
    setError(null);
    setDupMatches(null);
    try {
      setBusy("upload");
      const keys = await uploadDocs(docs, (k, key) => setDocs((d) => ({ ...d, [k]: { ...d[k], key } })));
      setBusy("send");
      const statement = form.statement.trim();
      await createAdminRequest({
        kind: "new_society",
        societyName: form.societyName.trim(),
        country,
        state: form.state.trim(),
        postalCode: form.postalCode.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
        centerLat: lat,
        centerLng: lng,
        radiusM: radius,
        towerName: form.towerName.trim(),
        flatNo: form.flatNo.trim(),
        occupancy,
        committeeRole: form.committeeRole.trim(),
        ...(statement ? { statement } : {}),
        ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
        ...(token ? { turnstileToken: token } : {}),
        docs: keys,
      });
      router.push("/admin-requests?submitted=1");
    } catch (err) {
      const matches = duplicateMatches(err);
      if (matches) setDupMatches(matches);
      else setError(errorMessage(err));
      // The token was spent; reset the widget for another try.
      setToken(null);
      setWidgetKey((k) => k + 1);
      setBusy(null);
    }
  }

  if (mine.loading && !mine.data) return <Loading />;

  if (pending) {
    return (
      <div className="mx-auto max-w-lg">
        <Panel className="text-center">
          <Clock className="mx-auto size-10 text-amber-500" />
          <h1 className="mt-3 text-xl font-semibold">
            You&apos;re founding <span className="text-accent">{pending.societyName}</span>
          </h1>
          <p className="mt-2 text-sm text-fg-muted">
            BorrowVault is verifying it — usually within a day. The moment it&apos;s live, you&apos;ll be its first admin and
            we&apos;ll give you a neighbour invite link and QR code to share. You can have one {t.community} registration open at a time.
          </p>
          <Link href="/admin-requests" className="mt-5 inline-block">
            <Button>See my requests</Button>
          </Link>
        </Panel>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={`Register your ${t.community}`}
        subtitle={`Any resident can start. Upload your ID and a proof that you live there. BorrowVault checks them, then opens your ${t.community} and makes you its first admin.`}
      />

      <div className="mb-4">
        <PilotLimits country={country} intro={`Your ${t.community} starts as a pilot. Until the BorrowVault team verifies it:`} />
      </div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        <Panel className="space-y-4">
          <h2 className="font-semibold">Your {t.community}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`${t.communityCap} name`} htmlFor="sname" error={errs.societyName ?? required(form.societyName)}>
              <Input id="sname" maxLength={120} placeholder="e.g. Prestige Lakeside Habitat" value={form.societyName} onChange={set("societyName")} />
            </Field>
            <Field label="Country" htmlFor="country" hint="Sets the currency, payments and dial code for everyone here.">
              <select
                id="country"
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value as Country);
                  setForm((f) => ({ ...f, state: "", postalCode: "", city: "" }));
                  setPostalNote(null);
                }}
                className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm focus:border-accent focus:outline-none"
              >
                <option value="IN">India (₹, UPI)</option>
                <option value="US">United States ($, Venmo/Zelle/Cash App/PayPal)</option>
              </select>
            </Field>
            <Field label={pmeta.label} htmlFor="postal" hint="We fill in the city and state from this." error={tried ? required(form.postalCode) : null}>
              <Input
                id="postal"
                inputMode="numeric"
                maxLength={12}
                placeholder={pmeta.placeholder}
                value={form.postalCode}
                onChange={set("postalCode")}
                onBlur={onPostalBlur}
              />
              {postalBusy ? <p className="mt-1 text-xs text-fg-muted">Looking it up…</p> : postalNote ? <p className="mt-1 text-xs text-fg-muted">{postalNote}</p> : null}
            </Field>
            <Field label="State" htmlFor="state" error={tried ? required(form.state) : null}>
              <select
                id="state"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                className="h-10 w-full rounded-lg border border-line bg-white px-3 text-sm focus:border-accent focus:outline-none"
              >
                <option value="">Select…</option>
                {statesFor(country).map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="City" htmlFor="city" error={errs.city ?? required(form.city)}>
              <Input id="city" maxLength={80} value={form.city} onChange={set("city")} />
            </Field>
          </div>
          <Field label="Address" htmlFor="addr" error={errs.address ?? required(form.address)}>
            <Textarea id="addr" maxLength={500} rows={2} value={form.address} onChange={set("address")} />
          </Field>

          <div className="rounded-xl border border-line bg-zinc-50/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <MapPin className="size-4 text-accent" /> Where is it?
              </p>
              <Button type="button" size="sm" variant="outline" onClick={useMyLocation} disabled={geoBusy}>
                {geoBusy ? <Loader2 className="animate-spin" /> : <Crosshair />} Use my current location
              </Button>
            </div>
            <p className="mb-3 text-xs text-fg-muted">
              Stand near the middle of the complex and tap the button. Handover and return photos are checked against this
              location to confirm they were taken inside the society.
            </p>
            {tried && !coordsOk ? <ErrorText>Tap “Use my current location” to set where the society is.</ErrorText> : null}
            {geoNote ? <p className="mt-2 text-xs text-fg-muted">{geoNote}</p> : null}
            {coordsOk ? (
              <a
                href={mapsUrl(lat, lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block text-xs text-accent hover:underline"
              >
                Check on Google Maps
              </a>
            ) : null}
          </div>
        </Panel>

        <Panel className="space-y-4">
          <h2 className="font-semibold">You</h2>
          <p className="text-sm text-fg-muted">
            Admins are residents too: once approved, you&apos;re also a member of your own flat.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tower / block" htmlFor="tower" error={errs.towerName ?? required(form.towerName)}>
              <Input id="tower" maxLength={60} placeholder="e.g. Tower A" value={form.towerName} onChange={set("towerName")} />
            </Field>
            <Field label="Flat number" htmlFor="flat" error={errs.flatNo ?? required(form.flatNo)}>
              <Input id="flat" maxLength={20} placeholder="e.g. 1204" value={form.flatNo} onChange={set("flatNo")} />
            </Field>
          </div>
          <Field label="You live here as">
            <div className="flex flex-wrap gap-2">
              {(["owner", "tenant", "family"] as const).map((o) => (
                <label
                  key={o}
                  className={`cursor-pointer rounded-full border px-4 py-1.5 text-sm capitalize ${occupancy === o ? "border-accent bg-emerald-50 text-accent" : "border-line"}`}
                >
                  <input type="radio" className="sr-only" name="occ" checked={occupancy === o} onChange={() => setOccupancy(o)} />
                  {o === "family" ? "Family member" : o}
                </label>
              ))}
            </div>
          </Field>
          <Field
            label="Your role in the society"
            htmlFor="role"
            error={errs.committeeRole ?? required(form.committeeRole)}
            hint="e.g. Resident, Secretary, Treasurer, Committee member."
          >
            <Input id="role" maxLength={60} value={form.committeeRole} onChange={set("committeeRole")} />
          </Field>
          <Field
            label="Anything we should know? (optional)"
            htmlFor="stmt"
            error={errs.statement}
            hint={`${form.statement.trim().length}/1000. e.g. how many flats, or who else on the committee will help.`}
          >
            <Textarea id="stmt" maxLength={1000} rows={3} value={form.statement} onChange={set("statement")} />
          </Field>
        </Panel>

        <Panel className="space-y-4">
          <div>
            <h2 className="font-semibold">Documents</h2>
            <p className="mt-1 text-sm text-fg-muted">
              Only BorrowVault&apos;s verification team can open these. Your neighbours and other admins never see them.
            </p>
          </div>
          <DocPicker kind="idProof" slot={docs.idProofKey} onPick={setDoc("idProofKey")} showMissing={tried} />
          <DocPicker kind="residenceProof" slot={docs.residenceProofKey} onPick={setDoc("residenceProofKey")} showMissing={tried} />
        </Panel>

        {dupMatches?.length ? (
          <DuplicateNotice
            matches={dupMatches}
            community={t.community}
            busy={!!busy}
            disabled={turnstileEnabled && !token}
            onRegisterAnyway={() => send(true)}
          />
        ) : null}

        <Turnstile key={widgetKey} action="admin_request" onToken={setToken} />
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={!!busy || !!dupMatches?.length || (turnstileEnabled && !token)}>
            {busy ? <Loader2 className="animate-spin" /> : null}
            {busy === "upload" ? "Uploading documents…" : busy === "send" ? "Sending…" : "Send for verification"}
          </Button>
          <Link href="/admin-requests" className="text-sm text-fg-muted hover:text-fg hover:underline">
            My requests
          </Link>
        </div>
      </form>
    </div>
  );
}

/** One line describing where/what a matched society is. */
function matchDescription(m: SocietyMatch): string {
  const parts: string[] = [];
  if (m.distanceM != null) parts.push(m.distanceM < 1000 ? `${m.distanceM} m away` : `${(m.distanceM / 1000).toFixed(1)} km away`);
  if (m.city) parts.push(m.city);
  if (m.source === "society") parts.push(`live · ${m.memberCount ?? 0} member${m.memberCount === 1 ? "" : "s"}`);
  else parts.push("already being registered by another resident");
  return parts.join(" · ");
}

/**
 * The duplicate-society soft block. We think this community already exists (or
 * is already being registered), so steer the user to join it; but let them
 * register anyway, because two real societies can share a name.
 */
function DuplicateNotice({
  matches,
  community,
  busy,
  disabled,
  onRegisterAnyway,
}: {
  matches: SocietyMatch[];
  community: string;
  busy: boolean;
  disabled?: boolean;
  onRegisterAnyway: () => void;
}) {
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
      <p className="flex items-center gap-2 font-medium text-amber-950">
        <AlertTriangle className="size-4 shrink-0" /> This {community} may already be on BorrowVault
      </p>
      <p className="mt-1 text-sm text-amber-900">
        If it&apos;s one of these, don&apos;t register it again — ask the admin for an invite or send a join request instead.
        Each {community} should exist once so neighbours all land in the same place.
      </p>
      <ul className="mt-3 space-y-2">
        {matches.map((m) => (
          <li key={`${m.source}:${m.id}`} className="rounded-lg border border-amber-200 bg-white px-3 py-2">
            <span className="block font-medium">{m.name}</span>
            <span className="block text-sm text-fg-muted">{matchDescription(m)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Link href="/onboarding">
          <Button type="button" size="sm">
            Find and join it
          </Button>
        </Link>
        <button
          type="button"
          disabled={busy || disabled}
          onClick={onRegisterAnyway}
          className="text-sm text-amber-900 underline hover:text-amber-950 disabled:opacity-50"
        >
          {busy ? "Sending…" : "This is a different community — register it anyway"}
        </button>
      </div>
    </div>
  );
}
