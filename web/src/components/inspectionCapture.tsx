"use client";

// Handover / return inspection capture on the web (blueprint wireframes 6.1 / 6.2),
// used by the browser and the Android app (a Trusted Web Activity over this site).
// Ported from the old Expo screen (app/app/booking/[id]/inspect.tsx +
// src/components/Evidence.tsx): one camera photo per slot, re-encoded to JPEG
// on the device, fingerprinted (SHA-256), stamped with a location fix when the
// browser gives one, then presign → PUT → finalize. The server re-hashes every
// upload and treats a missing fix as a flag, never a rejection.

import { Camera, CheckCircle2, Loader2, MapPin, MapPinOff, RotateCcw, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import * as api from "@/lib/api";
import { loc } from "@/lib/terms";
import type { BookingDetail, ChecklistAnswer, ChecklistItem, Geo, InspectionPhase } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ErrorText } from "./common";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input, Textarea } from "./ui/input";

export const VIDEO_SLOT = "video";
const VIDEO_TYPES = ["video/mp4", "video/quicktime"] as const;
const VIDEO_MAX = 100 * 1024 * 1024;
const PHOTO_MAX = 15 * 1024 * 1024;
const MAX_EDGE = 2560;
const FIX_MAX_AGE_MS = 30_000;

// ---- location ----

type GeoState = { permission: "unknown" | "granted" | "denied" | "unsupported"; latest: GeolocationPosition | null };

function toGeo(p: GeolocationPosition, capturedAt: Date): Geo {
  return {
    lat: p.coords.latitude,
    lng: p.coords.longitude,
    accuracyM: Math.round(p.coords.accuracy ?? 9999),
    capturedAt: capturedAt.toISOString(),
  };
}

/** High-accuracy watch while the capture screen is open (like the app's useLocationFix). */
function useGeoWatch() {
  // Rendered only after the booking loads in the browser, so navigator is available here.
  const [state, setState] = useState<GeoState>(() => ({
    permission: typeof navigator !== "undefined" && navigator.geolocation ? "unknown" : "unsupported",
    latest: null,
  }));
  const latest = useRef<GeolocationPosition | null>(null);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => {
        latest.current = p;
        setState({ permission: "granted", latest: p });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) setState((s) => ({ ...s, permission: "denied" }));
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  /** The fix to stamp on a photo: the watch fix if ≤30 s old, else a quick best-effort fix, else null. */
  async function shutterFix(capturedAt: Date): Promise<Geo | null> {
    const w = latest.current;
    if (w && Date.now() - w.timestamp <= FIX_MAX_AGE_MS) return toGeo(w, capturedAt);
    const fresh = await api.tryGeo();
    return fresh ? { ...fresh, capturedAt: capturedAt.toISOString() } : null;
  }

  return { ...state, shutterFix };
}

function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6_371_000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function GeofenceChip({ geo, society }: { geo: ReturnType<typeof useGeoWatch>; society: BookingDetail["society"] }) {
  if (geo.permission === "denied" || geo.permission === "unsupported") {
    return (
      <Badge variant="warn">
        <MapPinOff className="size-3" /> Location off: photos will be flagged &quot;no location&quot;
      </Badge>
    );
  }
  if (!geo.latest) {
    return (
      <Badge variant="warn">
        <Loader2 className="size-3 animate-spin" /> Getting your location…
      </Badge>
    );
  }
  const d = distanceM({ lat: geo.latest.coords.latitude, lng: geo.latest.coords.longitude }, { lat: society.centerLat, lng: society.centerLng });
  return d <= society.radiusM + (geo.latest.coords.accuracy ?? 0) ? (
    <Badge variant="good">
      <MapPin className="size-3" /> {loc("Inside the society", society.country)}
    </Badge>
  ) : (
    <Badge variant="bad">
      <MapPinOff className="size-3" /> {loc("Outside the society: photos will be flagged", society.country)}
    </Badge>
  );
}

// ---- photo processing ----

/**
 * Re-encode a camera photo to a fresh JPEG (≤2560 px edge). Normalises HEIC/PNG
 * from odd cameras to the jpeg the API accepts for inspections, drops EXIF, and
 * keeps the upload small on mobile data.
 */
async function toJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("encode failed");
    return blob;
  } finally {
    bitmap.close();
  }
}

type SlotItem =
  | { status: "working"; label: string; preview?: string }
  | { status: "verified"; mediaId: string; preview?: string; geo: boolean }
  | { status: "error"; error: string; preview?: string };

// ---- checklist ----

export function isAnswered(item: ChecklistItem, a: ChecklistAnswer | undefined): boolean {
  if (!a) return false;
  switch (item.type) {
    case "bool":
      return typeof a.ok === "boolean";
    case "percent":
      return typeof a.value === "number" && a.value >= 0 && a.value <= 100;
    case "count":
      return typeof a.value === "number" && Number.isInteger(a.value) && a.value >= 0;
    case "choice":
      return typeof a.value === "string" && (item.options ?? []).includes(a.value);
    case "text":
      return typeof a.value === "string" && a.value.trim().length > 0;
    default:
      return false;
  }
}

function Choice({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "rounded-full border px-3 py-1 text-sm",
        selected ? "border-accent bg-accent text-accent-fg" : "border-line bg-white hover:bg-zinc-50",
      )}
    >
      {children}
    </button>
  );
}

export function ChecklistForm({
  items,
  answers,
  onChange,
}: {
  items: ChecklistItem[];
  answers: Record<string, ChecklistAnswer>;
  onChange: (next: Record<string, ChecklistAnswer>) => void;
}) {
  const set = (id: string, patch: ChecklistAnswer) => onChange({ ...answers, [id]: { ...answers[id], ...patch } });
  return (
    <div className="space-y-4">
      {items.map((item) => {
        const a = answers[item.id];
        const done = isAnswered(item, a);
        return (
          <div key={item.id} className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-medium">
              <CheckCircle2 className={cn("size-4", done ? "text-accent" : "text-zinc-300")} /> {item.label}
            </p>
            {item.type === "bool" ? (
              <div className="flex gap-2">
                <Choice selected={a?.ok === true} onClick={() => set(item.id, { ok: true })}>
                  Yes
                </Choice>
                <Choice selected={a?.ok === false} onClick={() => set(item.id, { ok: false })}>
                  No
                </Choice>
              </div>
            ) : item.type === "choice" ? (
              <div className="flex flex-wrap gap-2">
                {(item.options ?? []).map((o) => (
                  <Choice key={o} selected={a?.value === o} onClick={() => set(item.id, { value: o })}>
                    {o}
                  </Choice>
                ))}
              </div>
            ) : item.type === "percent" || item.type === "count" ? (
              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={item.type === "percent" ? 100 : undefined}
                  step={1}
                  className="w-28"
                  value={typeof a?.value === "number" ? a.value : ""}
                  onChange={(e) => set(item.id, { value: e.target.value === "" ? undefined : Number(e.target.value) })}
                />
                {item.type === "percent" ? <span className="text-sm text-fg-muted">%</span> : null}
              </div>
            ) : (
              <Textarea
                rows={2}
                placeholder="Type here"
                value={typeof a?.value === "string" ? a.value : ""}
                onChange={(e) => set(item.id, { value: e.target.value })}
              />
            )}
            {item.type !== "text" ? (
              <Input
                placeholder="Note (optional)"
                value={a?.note ?? ""}
                onChange={(e) => set(item.id, { note: e.target.value || undefined })}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// ---- the capture form ----

export function InspectionCapture({ b, phase, onDone }: { b: BookingDetail; phase: InspectionPhase; onDone: () => void }) {
  const geo = useGeoWatch();
  const [items, setItems] = useState<Record<string, SlotItem>>({});
  const [answers, setAnswers] = useState<Record<string, ChecklistAnswer>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previews = useRef<string[]>([]);

  useEffect(() => () => previews.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const slots = b.photoSlotsSnapshot;
  const checklist = b.checklistSnapshot;
  const setItem = (slot: string, it: SlotItem) => setItems((s) => ({ ...s, [slot]: it }));
  const verified = (slot: string) => items[slot]?.status === "verified";

  async function capture(slot: string, file: File | undefined) {
    if (!file) return;
    const capturedAt = new Date();
    const isVideo = slot === VIDEO_SLOT;
    try {
      let blob: Blob;
      let mime: "image/jpeg" | "video/mp4" | "video/quicktime";
      if (isVideo) {
        if (!(VIDEO_TYPES as readonly string[]).includes(file.type)) throw new Error("Record the video as MP4 or MOV.");
        if (file.size > VIDEO_MAX) throw new Error("That video is over 100 MB. Record a shorter one (about 30 seconds).");
        blob = file;
        mime = file.type as "video/mp4" | "video/quicktime";
        setItem(slot, { status: "working", label: "Uploading…" });
      } else {
        setItem(slot, { status: "working", label: "Processing…" });
        blob = await toJpeg(file).catch(() => {
          throw new Error("Couldn't read that photo. Take it again with the camera.");
        });
        if (blob.size > PHOTO_MAX) throw new Error("That photo is too large. Take it again.");
        mime = "image/jpeg";
      }
      const preview = isVideo ? undefined : URL.createObjectURL(blob);
      if (preview) previews.current.push(preview);
      setItem(slot, { status: "working", label: "Uploading…", preview });
      const fix = await geo.shutterFix(capturedAt);
      const upload = new File([blob], `${slot}.${mime === "image/jpeg" ? "jpg" : mime === "video/mp4" ? "mp4" : "mov"}`, { type: mime });
      const mediaId = await api.uploadBookingMedia(b.id, phase, slot, upload, fix);
      setItem(slot, { status: "verified", mediaId, preview, geo: !!fix });
    } catch (err) {
      setItem(slot, { status: "error", error: err instanceof Error && !(err instanceof api.ApiError) ? err.message : api.errorMessage(err) });
    }
  }

  const slotsDone = slots.every(verified);
  const unanswered = checklist.filter((c) => !isAnswered(c, answers[c.id])).length;
  const video = items[VIDEO_SLOT];
  const videoPending = video?.status === "working";
  const canSubmit = slotsDone && !unanswered && !videoPending && !busy;
  const missing: string[] = [];
  if (!slotsDone) missing.push(`${slots.filter((s) => !verified(s)).length} photo(s) still to take`);
  if (unanswered) missing.push(`${unanswered} checklist item(s) unanswered`);
  if (videoPending) missing.push("video still uploading");

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      const ids = [...slots, ...(video?.status === "verified" ? [VIDEO_SLOT] : [])].map((s) => {
        const it = items[s];
        return it?.status === "verified" ? it.mediaId : "";
      });
      await api.submitInspection(b.id, { phase, mediaIds: ids.filter(Boolean), checklistAnswers: answers, geo: await geo.shutterFix(new Date()) });
      onDone();
    } catch (err) {
      setError(api.errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const otherSide = b.myRole === "lender" ? "borrower" : "lender";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <GeofenceChip geo={geo} society={b.society} />
      </div>

      {slots.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {slots.map((slot) => (
            <SlotTile key={slot} slot={slot} item={items[slot]} onFile={(f) => capture(slot, f)} />
          ))}
          <SlotTile slot={VIDEO_SLOT} video item={items[VIDEO_SLOT]} onFile={(f) => capture(VIDEO_SLOT, f)} />
        </div>
      ) : (
        <p className="text-sm text-fg-muted">No photos are required for this booking.</p>
      )}
      <p className="text-xs text-fg-muted">
        Use your phone&apos;s camera {loc("inside the society", b.country)}. Each photo is fingerprinted (SHA-256) and stamped with your
        location before upload, so neither side can swap it later. The video is optional.
      </p>

      {checklist.length ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold">Checklist</p>
          <ChecklistForm items={checklist} answers={answers} onChange={setAnswers} />
        </div>
      ) : null}

      {!canSubmit && missing.length ? <p className="text-xs text-fg-muted">{missing.join(" · ")}</p> : null}
      <ErrorText>{error}</ErrorText>
      <Button disabled={!canSubmit} onClick={submit}>
        {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Submit &amp; show to the {otherSide}
      </Button>
    </div>
  );
}

function SlotTile({ slot, item, video, onFile }: { slot: string; item: SlotItem | undefined; video?: boolean; onFile: (f: File | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const working = item?.status === "working";
  const open = () => input.current?.click();
  return (
    <div className="space-y-1">
      <button
        type="button"
        onClick={open}
        disabled={working}
        className={cn(
          "relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg border bg-zinc-50 text-sm",
          item?.status === "verified" ? "border-accent" : item?.status === "error" ? "border-red-300" : "border-dashed border-zinc-300",
        )}
      >
        {item?.preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local object URL
          <img src={item.preview} alt={slot} className="absolute inset-0 size-full object-cover" />
        ) : null}
        <span className="relative flex flex-col items-center gap-1 rounded-md bg-white/85 px-2 py-1 text-fg-muted">
          {working ? (
            <>
              <Loader2 className="size-5 animate-spin" /> {item.label}
            </>
          ) : item?.status === "verified" ? (
            <>
              <CheckCircle2 className="size-5 text-accent" /> {video ? "Video uploaded" : "Verified"}
            </>
          ) : item?.status === "error" ? (
            <>
              <RotateCcw className="size-5" /> Retake
            </>
          ) : video ? (
            <>
              <Video className="size-5" /> Add a video (optional)
            </>
          ) : (
            <>
              <Camera className="size-5" /> Take photo
            </>
          )}
        </span>
      </button>
      <p className="flex items-center justify-between gap-1 text-xs">
        <span className="font-medium capitalize">{slot}</span>
        {item?.status === "verified" && !item.geo ? <span className="text-amber-700">no location</span> : null}
        {item?.status === "verified" ? (
          <button type="button" className="text-fg-muted underline" onClick={open}>
            Retake
          </button>
        ) : null}
      </p>
      {item?.status === "error" ? <p className="text-xs text-red-700">{item.error}</p> : null}
      <input
        ref={input}
        type="file"
        accept={video ? VIDEO_TYPES.join(",") : "image/jpeg"}
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
