import assert from "node:assert/strict";
import { test } from "node:test";
import { countryFromOffset, countryOf, copyCountry, idProofExamples, loc, setCopyCountry } from "../terms.ts";

test("India copy is untouched, US copy reads natively", () => {
  const t = "Your society admin checks your flat. Societies and flats of neighbours.";
  assert.equal(loc(t, "IN"), t);
  assert.equal(loc(t, "US"), "Your community admin checks your unit. Communities and units of neighbors.");
  assert.equal(loc("works inside one gated society at a time", "US"), "works inside one community at a time");
});

test("only whole words change", () => {
  assert.equal(loc("a flatbed trolley, inflated", "US"), "a flatbed trolley, inflated");
});

test("country: society first, then phone, then the device clock", () => {
  const us = { status: "approved", country: "US" };
  const inPending = { status: "pending", country: "IN" };
  assert.equal(countryOf([inPending, us], "+919800000000", -330), "US");
  assert.equal(countryOf([inPending], "+15550101234", 300), "IN");
  assert.equal(countryOf([], "+919800000000", 300), "IN");
  assert.equal(countryOf([], "+15550101234", -330), "US");
  assert.equal(countryOf([], null, -330), "IN");
  assert.equal(countryFromOffset(300), "US");
});

test("loc follows the active country when none is given", () => {
  setCopyCountry("US");
  assert.equal(copyCountry(), "US");
  assert.equal(loc("society"), "community");
  setCopyCountry("IN");
  assert.equal(loc("society"), "society");
});

test("US applicants are never asked for Indian IDs", () => {
  assert.doesNotMatch(idProofExamples("US"), /Aadhaar|PAN/);
  assert.match(idProofExamples("IN"), /Aadhaar/);
});
