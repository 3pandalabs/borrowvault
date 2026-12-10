import { describe, expect, it } from "vitest";
import {
  assertMayRule,
  assertPilotListingValues,
  assertRoomForMember,
  PILOT_MAX_MEMBERS,
  pilotFull,
  pilotMaxValueMinor,
} from "../src/lib/pilot.js";

// Pure pilot-society rules (api/ROUTES.md "Pilot societies").

describe("pilot member cap", () => {
  it("is 50 approved memberships, admins included", () => {
    expect(PILOT_MAX_MEMBERS).toBe(50);
    expect(pilotFull("pilot", 49)).toBe(false);
    expect(pilotFull("pilot", 50)).toBe(true);
    expect(() => assertRoomForMember("pilot", 49)).not.toThrow();
  });
  it("the 51st approval fails with 409 society_full", () => {
    expect(() => assertRoomForMember("pilot", 50)).toThrow(expect.objectContaining({ code: "CONFLICT", message: "society_full", status: 409 }));
  });
  it("verified societies have no cap", () => {
    expect(pilotFull("verified", 5000)).toBe(false);
    expect(() => assertRoomForMember("verified", 5000)).not.toThrow();
  });
});

describe("pilot listing value cap", () => {
  it("caps at ₹5,000 (500000 paise) for India", () => {
    expect(pilotMaxValueMinor("IN")).toBe(500_000);
    expect(() => assertPilotListingValues("pilot", "IN", { depositPaise: 500_000, replacementValuePaise: 500_000 })).not.toThrow();
    expect(() => assertPilotListingValues("pilot", "IN", { depositPaise: 0, replacementValuePaise: null })).not.toThrow();
    expect(() => assertPilotListingValues("pilot", "IN", { depositPaise: 500_001 })).toThrow(
      expect.objectContaining({ code: "VALIDATION", message: "pilot_value_cap", status: 400 }),
    );
  });
  it("caps at $2,000 (200000 cents) for the US", () => {
    expect(pilotMaxValueMinor("US")).toBe(200_000);
    expect(() => assertPilotListingValues("pilot", "US", { depositPaise: 200_000, replacementValuePaise: 200_000 })).not.toThrow();
    // Over the US cap but under the IN cap: must still fail for a US society.
    expect(() => assertPilotListingValues("pilot", "US", { depositPaise: 200_001 })).toThrow(
      expect.objectContaining({ code: "VALIDATION", message: "pilot_value_cap", status: 400 }),
    );
    expect(() => assertPilotListingValues("pilot", "US", { depositPaise: 0, replacementValuePaise: 400_000 })).toThrow(
      expect.objectContaining({ message: "pilot_value_cap" }),
    );
  });
  it("defaults an unknown/legacy country to the India cap", () => {
    expect(pilotMaxValueMinor(null)).toBe(500_000);
    expect(() => assertPilotListingValues("pilot", null, { depositPaise: 500_000 })).not.toThrow();
  });
  it("verified societies aren't capped, in either country", () => {
    expect(() => assertPilotListingValues("verified", "IN", { depositPaise: 5_000_000, replacementValuePaise: 9_000_000 })).not.toThrow();
    expect(() => assertPilotListingValues("verified", "US", { depositPaise: 5_000_000, replacementValuePaise: 9_000_000 })).not.toThrow();
  });
});

describe("who rules disputes", () => {
  it("pilot: platform admins only", () => {
    expect(() => assertMayRule("pilot", false)).toThrow(expect.objectContaining({ code: "FORBIDDEN", message: "pilot_platform_rules" }));
    expect(() => assertMayRule("pilot", true)).not.toThrow();
  });
  it("verified: society admins too", () => {
    expect(() => assertMayRule("verified", false)).not.toThrow();
  });
});
