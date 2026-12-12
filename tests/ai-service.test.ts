import { describe, it, expect, vi, beforeEach } from "vitest";
import { generatePosts, AiError, type TextGenerator } from "@/lib/ai/gemini";
import { aiPostSchema, generateRequestSchema } from "@/lib/validation/ai";
import { buildGeneratePrompt, type BusinessContext } from "@/lib/ai/prompts";
import { rateLimit, _resetRateLimits } from "@/lib/utils/rate-limit";

const good = { posts: [{ title: "T", caption: "C", hashtags: ["#a", "b"], cta: "Go", suggestedPlatform: "INSTAGRAM", category: "promo", claims: [] }] };
const fake = (...replies: string[]): TextGenerator & { calls: number } => {
  let i = 0; const g = { calls: 0, generate: async () => { g.calls++; return replies[Math.min(i++, replies.length - 1)]; } };
  return g;
};

describe("generatePosts", () => {
  it("parses valid JSON and strips # from hashtags", async () => {
    const posts = await generatePosts(fake(JSON.stringify(good)), "p");
    expect(posts[0].hashtags).toEqual(["a", "b"]);
  });
  it("accepts JSON wrapped in code fences", async () => {
    const posts = await generatePosts(fake("```json\n" + JSON.stringify(good) + "\n```"), "p");
    expect(posts).toHaveLength(1);
  });
  it("retries once after invalid output, then succeeds", async () => {
    const g = fake("not json", JSON.stringify(good));
    await generatePosts(g, "p");
    expect(g.calls).toBe(2);
  });
  it("throws AI_INVALID_OUTPUT after two bad replies", async () => {
    const g = fake(JSON.stringify({ posts: [{ title: "only title" }] }));
    await expect(generatePosts(g, "p")).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(g.calls).toBe(2);
  });
  it("propagates provider failures", async () => {
    const g: TextGenerator = { generate: async () => { throw new AiError("down", "AI_UNAVAILABLE", 503); } };
    await expect(generatePosts(g, "p")).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
  });
});

describe("schemas", () => {
  it("rejects a post with a bad platform", () => {
    expect(aiPostSchema.safeParse({ ...good.posts[0], suggestedPlatform: "TIKTOK" }).success).toBe(false);
  });
  it("rejects a generate request with a short topic or unknown tone", () => {
    const base = { businessId: "b", topic: "Spring sale", tone: "FRIENDLY", platform: "FACEBOOK", contentType: "SPECIAL_OFFER" };
    expect(generateRequestSchema.safeParse(base).success).toBe(true);
    expect(generateRequestSchema.safeParse({ ...base, topic: "x" }).success).toBe(false);
    expect(generateRequestSchema.safeParse({ ...base, tone: "ANGRY" }).success).toBe(false);
  });
});

describe("prompt", () => {
  it("includes verified facts and prohibited phrases", () => {
    const b: BusinessContext = { name: "Bean", description: "d", industry: "cafe", targetAudience: "all", brandVoice: "warm", language: "English", productsServices: ["Espresso"], keyFacts: ["Open 7am"], prohibitedPhrases: ["cheapest"] };
    const p = buildGeneratePrompt(b, generateRequestSchema.parse({ businessId: "b", topic: "Launch day", tone: "FRIENDLY", platform: "FACEBOOK", contentType: "BRAND_AWARENESS" }));
    expect(p).toContain("- Open 7am");
    expect(p).toContain("PROHIBITED_PHRASES: cheapest");
  });
});

describe("rateLimit", () => {
  beforeEach(_resetRateLimits);
  it("blocks after the limit and resets after the window", () => {
    for (let i = 0; i < 3; i++) expect(rateLimit("u", 3, 1000, 0).ok).toBe(true);
    expect(rateLimit("u", 3, 1000, 500).ok).toBe(false);
    expect(rateLimit("u", 3, 1000, 1500).ok).toBe(true);
  });
});
