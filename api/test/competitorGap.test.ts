import { describe, expect, it } from "vitest";
import { CATEGORIES, CATEGORY_BY_KEY } from "../src/lib/categories.js";

vi_env();
function vi_env() {
  Object.assign(process.env, {
    DATABASE_URL: process.env.DATABASE_URL || "postgres://nobody:nothing@127.0.0.1:1/none",
    JWT_SECRET: "test-secret-test-secret-test-secret",
    R2_ACCOUNT_ID: "t",
    R2_ACCESS_KEY_ID: "t",
    R2_SECRET_ACCESS_KEY: "t",
    R2_ENDPOINT: "https://r2.invalid",
    TEMPORAL_ADDRESS: "127.0.0.1:1",
  });
}

describe("categories", () => {
  it("has unique keys and the new categories", () => {
    const keys = CATEGORIES.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of ["garden", "cleaning", "moving_ladders", "games_books", "fitness", "music_lessons", "tech_help", "cooking_lessons"]) {
      expect(CATEGORY_BY_KEY.has(k)).toBe(true);
    }
  });
  it("items have photo slots and unique checklist ids; skills have neither", () => {
    for (const c of CATEGORIES) {
      if (c.kind === "skill") {
        expect(c.checklistTemplate).toEqual([]);
        expect(c.requiredPhotoSlots).toEqual([]);
      } else {
        expect(c.requiredPhotoSlots.length).toBeGreaterThan(0);
        const ids = c.checklistTemplate.map((x) => x.id);
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
  });
});

describe("prohibited-item guard", () => {
  it("flags prohibited terms and lets ordinary tools through", async () => {
    const { prohibitedTerm } = await import("../src/lib/moderation.js");
    expect(prohibitedTerm("Air rifle", "")).toBe("rifle");
    expect(prohibitedTerm("Bottle of whisky", "alcohol for party")).toBe("alcohol");
    expect(prohibitedTerm("Hot glue gun", "baby car seat, nail gun, heat gun")).toBeNull();
    expect(prohibitedTerm(null, undefined)).toBeNull();
  });
});

describe("alertMatches", () => {
  it("matches on category, kind and substring; empty filters match all", async () => {
    const { alertMatches } = await import("../src/lib/listingAlerts.js");
    const l = { category: "moving_ladders", kind: "item" as const, title: "Aluminium Ladder 6ft", description: "folds" };
    expect(alertMatches({ category: "moving_ladders", q: null, kind: null }, l)).toBe(true);
    expect(alertMatches({ category: "garden", q: null, kind: null }, l)).toBe(false);
    expect(alertMatches({ category: null, q: "ladder", kind: null }, l)).toBe(true);
    expect(alertMatches({ category: null, q: "drill", kind: null }, l)).toBe(false);
    expect(alertMatches({ category: null, q: null, kind: "skill" }, l)).toBe(false);
    expect(alertMatches({ category: null, q: null, kind: null }, l)).toBe(true);
  });
});
