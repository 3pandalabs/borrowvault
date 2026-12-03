import { describe, expect, it } from "vitest";
import { buildPayment, isValidUsHandle, minorToDecimal, normalizeHandle, payoutOf } from "../src/lib/paymentRail.js";

const bookingId = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

describe("minorToDecimal", () => {
  it("formats paise/cents with 2 decimals (integer math)", () => {
    expect(minorToDecimal(35000)).toBe("350.00");
    expect(minorToDecimal(2505)).toBe("25.05");
    expect(minorToDecimal(0)).toBe("0.00");
  });
  it("rejects negatives/non-integers", () => {
    expect(() => minorToDecimal(-1)).toThrow();
    expect(() => minorToDecimal(1.5)).toThrow();
  });
});

describe("normalizeHandle", () => {
  it("strips a leading @ or $ and trims", () => {
    expect(normalizeHandle(" @john ")).toBe("john");
    expect(normalizeHandle("$cashtag")).toBe("cashtag");
    expect(normalizeHandle("plain")).toBe("plain");
  });
});

describe("isValidUsHandle", () => {
  it("venmo/cashapp/paypal usernames", () => {
    expect(isValidUsHandle("venmo", "@john-doe")).toBe(true);
    expect(isValidUsHandle("venmo", "ab")).toBe(false); // too short
    expect(isValidUsHandle("cashapp", "$John_1")).toBe(true);
    expect(isValidUsHandle("cashapp", "1john")).toBe(false); // must start with a letter
    expect(isValidUsHandle("paypal", "john123")).toBe(true);
    expect(isValidUsHandle("paypal", "john.doe")).toBe(false);
  });
  it("zelle accepts email or US phone", () => {
    expect(isValidUsHandle("zelle", "jane@example.com")).toBe(true);
    expect(isValidUsHandle("zelle", "(415) 555-0199")).toBe(true);
    expect(isValidUsHandle("zelle", "nope")).toBe(false);
  });
});

describe("payoutOf", () => {
  const u = { upiVpa: "anil@okhdfc", payRail: "venmo" as const, payHandle: "anil-v" };
  it("IN uses UPI VPA, US uses chosen rail+handle", () => {
    expect(payoutOf(u, "IN")).toEqual({ rail: "upi", handle: "anil@okhdfc" });
    expect(payoutOf(u, "US")).toEqual({ rail: "venmo", handle: "anil-v" });
  });
  it("null when the needed handle is unset", () => {
    expect(payoutOf({ upiVpa: null, payRail: "venmo", payHandle: "x5678" }, "IN")).toBeNull();
    expect(payoutOf({ upiVpa: "a@ok", payRail: null, payHandle: null }, "US")).toBeNull();
  });
});

describe("buildPayment links", () => {
  const common = { payeeName: "Anil S", amountMinor: 2500, bookingId, purpose: "rental fee" as const };
  it("upi", () => {
    const p = buildPayment({ rail: "upi", handle: "anil@okhdfc", ...common })!;
    expect(p.link).toBe("upi://pay?pa=anil@okhdfc&pn=Anil%20S&am=25.00&cu=INR&tn=BV-1a2b3c4d%20rental%20fee");
    expect(p.text).toContain("₹25.00");
  });
  it("venmo", () => {
    const p = buildPayment({ rail: "venmo", handle: "@anil-v", ...common })!;
    expect(p.link).toBe("https://venmo.com/?txn=pay&audience=private&recipients=anil-v&amount=25.00&note=BV-1a2b3c4d%20rental%20fee");
    expect(p.handle).toBe("anil-v");
    expect(p.text).toContain("$25.00");
  });
  it("cashapp", () => {
    const p = buildPayment({ rail: "cashapp", handle: "$AnilS", ...common })!;
    expect(p.link).toBe("https://cash.app/$AnilS/25.00");
  });
  it("paypal forces USD", () => {
    const p = buildPayment({ rail: "paypal", handle: "anils", ...common })!;
    expect(p.link).toBe("https://paypal.me/anils/25.00USD");
  });
  it("zelle has no link, copy-to-pay text", () => {
    const p = buildPayment({ rail: "zelle", handle: "anil@example.com", ...common })!;
    expect(p.link).toBeNull();
    expect(p.text).toBe("Send $25.00 via Zelle to anil@example.com — reference BV-1a2b3c4d");
  });
  it("null when nothing to pay", () => {
    expect(buildPayment({ rail: "venmo", handle: "anil-v", payeeName: "x", amountMinor: 0, bookingId, purpose: "deposit" })).toBeNull();
    expect(buildPayment({ rail: "venmo", handle: "", payeeName: "x", amountMinor: 100, bookingId, purpose: "deposit" })).toBeNull();
  });
});
