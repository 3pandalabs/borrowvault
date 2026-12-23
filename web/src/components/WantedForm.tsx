"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { errorMessage, getCategories } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { ListingKind, WantedInput } from "@/lib/types";
import { ErrorText, Field, Panel, PanelTitle, selectClass } from "./common";
import { Button } from "./ui/button";
import { Input, Textarea } from "./ui/input";

export type WantedFormValue = Omit<WantedInput, "societyId">;

/** Local YYYY-MM-DD -> ISO at local midnight, or undefined for an empty field. */
function toIso(d: string): string | undefined {
  if (!d) return undefined;
  const dt = new Date(d);
  return Number.isNaN(dt.getTime()) ? undefined : dt.toISOString();
}

export function WantedForm({ submitLabel, onSubmit }: { submitLabel: string; onSubmit: (v: WantedFormValue) => Promise<void> }) {
  const categories = useAsync(getCategories, "categories");
  const [kind, setKind] = useState<ListingKind>("item");
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const presets = (categories.data ?? []).filter((c) => c.kind === kind);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!category) return setError("Pick a category.");
    if (title.trim().length < 3) return setError("Give your request a short title.");
    const neededFrom = toIso(from);
    const neededUntil = toIso(until);
    if (neededFrom && neededUntil && new Date(neededUntil) <= new Date(neededFrom)) {
      return setError("The 'until' date must be after the 'from' date.");
    }
    setBusy(true);
    try {
      await onSubmit({
        kind,
        category,
        title: title.trim(),
        description: description.trim(),
        ...(neededFrom ? { neededFrom } : {}),
        ...(neededUntil ? { neededUntil } : {}),
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Panel className="space-y-4">
        <PanelTitle>What are you looking for?</PanelTitle>
        <div className="flex gap-2">
          {(["item", "skill"] as const).map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => {
                setKind(k);
                setCategory("");
              }}
              className={`flex-1 rounded-xl border px-4 py-3 text-left text-sm ${kind === k ? "border-accent bg-emerald-50" : "border-line"}`}
            >
              <span className="block font-medium">{k === "item" ? "An item" : "A skill or service"}</span>
              <span className="text-fg-muted">{k === "item" ? "A thing to borrow, like a drill or a ladder" : "Tutoring, repairs, help with a move"}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="cat">
            <select id="cat" required className={selectClass} value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="" disabled>
                {categories.loading ? "Loading…" : "Choose…"}
              </option>
              {presets.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title" htmlFor="title">
            <Input id="title" required maxLength={120} placeholder={kind === "item" ? "A pressure washer for Sunday" : "An hour of maths tutoring"} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        </div>
        <Field label="Details (optional)" htmlFor="desc" hint="Say when you need it and anything specific. Neighbours who can help will offer.">
          <Textarea id="desc" rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Needed from (optional)" htmlFor="from">
            <Input id="from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Needed until (optional)" htmlFor="until">
            <Input id="until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
          </Field>
        </div>
      </Panel>

      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null} {submitLabel}
        </Button>
        <Link href="/wanted">
          <Button type="button" variant="ghost">
            Cancel
          </Button>
        </Link>
      </div>
    </form>
  );
}
