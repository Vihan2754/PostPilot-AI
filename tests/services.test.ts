import { describe, it, expect, vi, beforeEach } from "vitest";

const db = vi.hoisted(() => ({
  business: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  post: { create: vi.fn() },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));

import { getOwnedBusiness, createBusiness, updateBusiness } from "@/services/business.service";
import { createPost } from "@/services/post.service";
import { generateContent } from "@/services/ai.service";
import { businessSchema, createPostSchema, registerSchema } from "@/lib/validation/schemas";

beforeEach(() => vi.clearAllMocks());

describe("business ownership", () => {
  it("queries by id AND userId, and returns 404 for someone else's business", async () => {
    db.business.findFirst.mockResolvedValue(null);
    await expect(getOwnedBusiness("u1", "b-other")).rejects.toMatchObject({ status: 404 });
    expect(db.business.findFirst).toHaveBeenCalledWith({ where: { id: "b-other", userId: "u1" } });
  });
  it("does not update a business the user does not own", async () => {
    db.business.findFirst.mockResolvedValue(null);
    await expect(updateBusiness("u1", "b-other", { name: "Hack" })).rejects.toMatchObject({ status: 404 });
    expect(db.business.update).not.toHaveBeenCalled();
  });
  it("creates mock social accounts for both platforms with the business", async () => {
    db.business.create.mockResolvedValue({ id: "b1" });
    await createBusiness("u1", businessSchema.parse({ name: "Bean", description: "Great coffee shop here", industry: "Cafe", targetAudience: "Locals", brandVoice: "Warm" }));
    const data = db.business.create.mock.calls[0][0].data;
    expect(data.userId).toBe("u1");
    expect(data.socialAccounts.create.map((a: { platform: string; isMock: boolean }) => [a.platform, a.isMock])).toEqual([["FACEBOOK", true], ["INSTAGRAM", true]]);
  });
});

describe("post creation", () => {
  const input = createPostSchema.parse({ businessId: "b1", title: "T", caption: "Hello", platforms: ["FACEBOOK"], contentType: "BRAND_AWARENESS" });
  it("always starts as DRAFT, even if the client tries to set a status", async () => {
    db.business.findFirst.mockResolvedValue({ id: "b1", description: "", keyFacts: [], productsServices: [], prohibitedPhrases: [] });
    db.post.create.mockResolvedValue({ id: "p1" });
    await createPost("u1", { ...input, approvalStatus: "APPROVED" } as never);
    expect(db.post.create.mock.calls[0][0].data.approvalStatus).toBe("DRAFT");
  });
  it("is rejected for a business the user does not own", async () => {
    db.business.findFirst.mockResolvedValue(null);
    await expect(createPost("u1", input)).rejects.toMatchObject({ status: 404 });
    expect(db.post.create).not.toHaveBeenCalled();
  });
  it("stores the first version for history", async () => {
    db.business.findFirst.mockResolvedValue({ id: "b1", description: "", keyFacts: [], productsServices: [], prohibitedPhrases: [] });
    await createPost("u1", input);
    expect(db.post.create.mock.calls[0][0].data.versions.create.caption).toBe("Hello");
  });
});

describe("generateContent (end to end with a fake model)", () => {
  const biz = { id: "b1", name: "Bean", description: "Coffee", industry: "cafe", targetAudience: "all", brandVoice: "warm", language: "English", productsServices: [], keyFacts: ["Open 7am"], prohibitedPhrases: [] };
  const reply = (caption: string) => JSON.stringify({ posts: [{ title: "T", caption, hashtags: ["a"], cta: "Visit", suggestedPlatform: "FACEBOOK", category: "promo", claims: [] }] });
  const req = { businessId: "b1", topic: "Launch", tone: "FRIENDLY", platform: "FACEBOOK", contentType: "SPECIAL_OFFER", variations: 1 } as const;

  it("flags an invented discount and requires review", async () => {
    db.business.findFirst.mockResolvedValue(biz);
    const [p] = await generateContent("u1", req, { generate: async () => reply("Get 40% off today!") });
    expect(p.requiresReview).toBe(true);
    expect(p.qualityScore).toBeLessThan(100);
  });
  it("returns a clean post when nothing unsupported is claimed", async () => {
    db.business.findFirst.mockResolvedValue(biz);
    const [p] = await generateContent("u1", req, { generate: async () => reply("Start your morning with something warm.") });
    expect(p.requiresReview).toBe(false);
  });
  it("never calls the model for a business the user does not own", async () => {
    db.business.findFirst.mockResolvedValue(null);
    const gen = { generate: vi.fn() };
    await expect(generateContent("u1", req, gen)).rejects.toMatchObject({ status: 404 });
    expect(gen.generate).not.toHaveBeenCalled();
  });
});

describe("request validation", () => {
  it("rejects weak passwords and bad emails", () => {
    expect(registerSchema.safeParse({ name: "Al", email: "nope", password: "12345678" }).success).toBe(false);
    expect(registerSchema.safeParse({ name: "Al", email: "A@B.com", password: "short" }).success).toBe(false);
    expect(registerSchema.parse({ name: "Al", email: "A@B.com", password: "longenough" }).email).toBe("a@b.com");
  });
  it("requires at least one platform for a post", () => {
    expect(createPostSchema.safeParse({ businessId: "b", title: "t", caption: "c", platforms: [], contentType: "ENGAGEMENT" }).success).toBe(false);
  });
});
