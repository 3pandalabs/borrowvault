// ZIP/PIN → {city, state} lookup for the register address flow (dual-country §11).
// Free, no-key providers: Zippopotam (US) + India Post (IN), both CORS-enabled. A
// successful lookup also PROVES the code is real (our "not fake at the postal level"
// check). This is the PROVIDER SEAM: swap `lookupPostal` for Google Places / a paid
// address verifier later without touching the form.
import type { Country } from "./types";

export type PostalResult = { city: string; state: string };

export async function lookupPostal(country: Country, code: string): Promise<PostalResult | null> {
  const c = code.trim();
  try {
    if (country === "US") {
      const r = await fetch(`https://api.zippopotam.us/us/${encodeURIComponent(c)}`);
      if (!r.ok) return null;
      const d = (await r.json()) as { places?: Array<Record<string, string>> };
      const p = d.places?.[0];
      return p ? { city: p["place name"], state: p["state abbreviation"] } : null;
    }
    const r = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(c)}`);
    if (!r.ok) return null;
    const d = (await r.json()) as Array<{ Status?: string; PostOffice?: Array<Record<string, string>> }>;
    const o = d?.[0];
    if (o?.Status !== "Success" || !o.PostOffice?.length) return null;
    const po = o.PostOffice[0];
    return { city: po.District || po.Block || po.Name, state: po.State };
  } catch {
    return null;
  }
}
