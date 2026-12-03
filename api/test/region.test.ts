import { describe, expect, it } from "vitest";
import { formatMinor, isCountry, regionFor, societyTimezone } from "../src/lib/region.js";

describe("regionFor", () => {
  it("resolves IN and US configs", () => {
    expect(regionFor("IN")).toMatchObject({ currency: "INR", currencySymbol: "₹", paymentRail: "upi", dialCode: "+91", communityTerm: "society" });
    expect(regionFor("US")).toMatchObject({ currency: "USD", currencySymbol: "$", paymentRail: "us_p2p", dialCode: "+1", communityTerm: "community" });
  });
  it("defaults unknown/legacy/null to IN", () => {
    for (const x of [null, undefined, "", "GB", "in"]) expect(regionFor(x).country).toBe("IN");
  });
});

describe("isCountry", () => {
  it("accepts only IN/US", () => {
    expect(isCountry("IN")).toBe(true);
    expect(isCountry("US")).toBe(true);
    for (const bad of ["in", "USA", "", null, 1]) expect(isCountry(bad)).toBe(false);
  });
});

describe("societyTimezone", () => {
  it("uses the explicit zone when set", () => {
    expect(societyTimezone({ country: "US", timezone: "America/Chicago" })).toBe("America/Chicago");
  });
  it("falls back to the country default", () => {
    expect(societyTimezone({ country: "US", timezone: null })).toBe("America/New_York");
    expect(societyTimezone({ country: "IN" })).toBe("Asia/Kolkata");
    expect(societyTimezone({ country: null, timezone: null })).toBe("Asia/Kolkata");
  });
});

describe("formatMinor", () => {
  it("formats INR with ₹ and Indian grouping", () => {
    expect(formatMinor(35000, "IN")).toBe("₹350");
    expect(formatMinor(35050, "IN")).toBe("₹350.50");
    expect(formatMinor(150000000, "IN")).toBe("₹15,00,000");
    expect(formatMinor(0, "IN")).toBe("₹0");
  });
  it("formats USD with $ and US grouping", () => {
    expect(formatMinor(35000, "US")).toBe("$350");
    expect(formatMinor(35005, "US")).toBe("$350.05");
    expect(formatMinor(150000000, "US")).toBe("$1,500,000");
  });
  it("keeps the sign and drops .00 only when whole", () => {
    expect(formatMinor(-2500, "US")).toBe("-$25");
    expect(formatMinor(1, "IN")).toBe("₹0.01");
  });
  it("rejects non-integers", () => {
    expect(() => formatMinor(10.5, "IN")).toThrow();
  });
});
