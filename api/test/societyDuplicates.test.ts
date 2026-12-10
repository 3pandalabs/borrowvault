import { describe, expect, it } from "vitest";
import { classifyCandidate, type DuplicateInput, normalizeSocietyName } from "../src/lib/societyMatch.js";

describe("normalizeSocietyName", () => {
  it("folds case, punctuation and whitespace so spelling variants compare equal", () => {
    const canonical = normalizeSocietyName("Prestige Lakeside Habitat");
    expect(normalizeSocietyName("prestige  lakeside habitat")).toBe(canonical);
    expect(normalizeSocietyName("Prestige Lakeside-Habitat")).toBe(canonical);
    expect(normalizeSocietyName("  PRESTIGE   LAKESIDE   HABITAT  ")).toBe(canonical);
    expect(normalizeSocietyName("Prestige, Lakeside & Habitat")).toBe(canonical);
  });

  it("strips accents", () => {
    expect(normalizeSocietyName("Résidence Élan")).toBe(normalizeSocietyName("Residence Elan"));
  });

  it("keeps genuinely different names distinct", () => {
    expect(normalizeSocietyName("Green Meadows")).not.toBe(normalizeSocietyName("Green Meadows Phase 2"));
    expect(normalizeSocietyName("Tower A")).not.toBe(normalizeSocietyName("Tower B"));
  });
});

describe("classifyCandidate", () => {
  const proposed: DuplicateInput = {
    name: "Green Meadows",
    country: "IN",
    city: "Pune",
    postalCode: "411045",
    centerLat: 18.56,
    centerLng: 73.78,
  };
  const base = { id: "s1", city: "Pune", postalCode: "411045", centerLat: 18.5605, centerLng: 73.7805 };

  it("flags same name in the same postcode, even far from the centre", () => {
    const far = classifyCandidate({ ...base, name: "green  meadows", centerLat: 19.9, centerLng: 74.9 }, proposed);
    expect(far?.reason).toBe("name");
  });

  it("flags a different name sitting on top of the proposed centre", () => {
    const near = classifyCandidate({ ...base, name: "Sunrise Towers", postalCode: "999999", city: "Nowhere" }, proposed);
    expect(near?.reason).toBe("location");
    expect(near?.distanceM).toBeLessThanOrEqual(400);
  });

  it("reports name_and_location when both match", () => {
    expect(classifyCandidate({ ...base, name: "Green Meadows" }, proposed)?.reason).toBe("name_and_location");
  });

  it("does not flag the same name in a different city far away", () => {
    expect(
      classifyCandidate({ ...base, name: "Green Meadows", city: "Mumbai", postalCode: "400001", centerLat: 19.07, centerLng: 72.87 }, proposed),
    ).toBeNull();
  });

  it("does not flag an unrelated nearby-but-not-close society", () => {
    expect(
      classifyCandidate({ ...base, name: "Blue Ridge", postalCode: "560001", city: "Bengaluru", centerLat: 18.57, centerLng: 73.79 }, proposed),
    ).toBeNull();
  });
});
