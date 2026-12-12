import { describe, it, expect } from "vitest";
import { validateClaims, qualityScore, requiresManualReview, type TrustedContext } from "@/lib/ai/claim-validator";

const ctx: TrustedContext = {
  description: "A neighbourhood coffee roaster",
  keyFacts: ["Open daily 7am to 6pm", "Beans roasted in-house", "Offers 15% off for students"],
  productsServices: ["Espresso", "Cold brew"],
  prohibitedPhrases: ["cheapest in town"],
};
const base = { title: "Fresh roast", caption: "Come try our espresso.", cta: "Visit us today", hashtags: ["coffee"], claims: [] };

describe("validateClaims", () => {
  it("passes a post with only creative language", () => {
    const w = validateClaims({ ...base, caption: "Warm up your morning with a cup that feels like a hug." }, ctx);
    expect(w).toEqual([]);
    expect(requiresManualReview(w)).toBe(false);
  });
  it("flags an invented discount", () => {
    const w = validateClaims({ ...base, caption: "Get 50% off all drinks this week!" }, ctx);
    expect(w.some((x) => x.code === "UNSUPPORTED_CLAIM")).toBe(true);
    expect(requiresManualReview(w)).toBe(true);
  });
  it("accepts a discount that matches verified facts", () => {
    const w = validateClaims({ ...base, caption: "Students get 15% off." }, ctx);
    expect(w.filter((x) => x.code === "UNSUPPORTED_CLAIM")).toEqual([]);
  });
  it("rejects a supplied discount with the wrong number", () => {
    const w = validateClaims({ ...base, caption: "Students get 25% off." }, ctx);
    expect(w.some((x) => x.code === "UNSUPPORTED_CLAIM")).toBe(true);
  });
  it("flags invented awards, guarantees and statistics", () => {
    for (const caption of ["Our award-winning roast.", "100% money-back guarantee.", "Loved by 10,000 customers."]) {
      expect(validateClaims({ ...base, caption }, ctx).some((x) => x.code === "UNSUPPORTED_CLAIM")).toBe(true);
    }
  });
  it("flags claims the model marked unverified", () => {
    const w = validateClaims({ ...base, claims: [{ text: "Sourced from one farm", basis: "unverified" }] }, ctx);
    expect(requiresManualReview(w)).toBe(true);
  });
  it("catches a supplied_fact that does not match trusted facts", () => {
    const w = validateClaims({ ...base, claims: [{ text: "Roasted in a solar powered facility", basis: "supplied_fact" }] }, ctx);
    expect(w.some((x) => x.code === "UNSUPPORTED_CLAIM")).toBe(true);
  });
  it("allows a supplied_fact that matches", () => {
    const w = validateClaims({ ...base, claims: [{ text: "Beans roasted in-house", basis: "supplied_fact" }] }, ctx);
    expect(w).toEqual([]);
  });
  it("flags prohibited phrases case-insensitively", () => {
    const w = validateClaims({ ...base, caption: "We are the Cheapest In Town." }, ctx);
    expect(w.some((x) => x.code === "PROHIBITED_PHRASE")).toBe(true);
  });
  it("flags missing CTA, many hashtags and repeated phrases at lower severity", () => {
    const w = validateClaims({ ...base, cta: " ", hashtags: Array(20).fill("x"), caption: "fresh coffee every day. fresh coffee every day." }, ctx);
    const codes = w.map((x) => x.code);
    expect(codes).toEqual(expect.arrayContaining(["MISSING_CTA", "TOO_MANY_HASHTAGS", "REPEATED_PHRASE"]));
    expect(requiresManualReview(w)).toBe(false);
  });
  it("scores lower when warnings are severe", () => {
    const bad = validateClaims({ ...base, caption: "50% off, award-winning, guaranteed!" }, ctx);
    expect(qualityScore(bad)).toBeLessThan(qualityScore([]));
  });
});
