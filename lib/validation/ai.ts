import { z } from "zod";

export const TONES = ["PROFESSIONAL","FRIENDLY","CONVERSATIONAL","HUMOROUS","PROMOTIONAL","EDUCATIONAL","INSPIRATIONAL","PERSUASIVE"] as const;
export const CONTENT_TYPES = ["PRODUCT_PROMOTION","NEW_PRODUCT_ANNOUNCEMENT","EDUCATIONAL","BRAND_AWARENESS","SPECIAL_OFFER","EVENT_ANNOUNCEMENT","ENGAGEMENT","SEASONAL_CAMPAIGN"] as const;
export const PLATFORMS = ["FACEBOOK","INSTAGRAM"] as const;

export const generateRequestSchema = z.object({
  businessId: z.string().min(1),
  topic: z.string().trim().min(3).max(500),
  targetAudience: z.string().trim().max(300).optional(),
  tone: z.enum(TONES),
  platform: z.enum(PLATFORMS),
  contentType: z.enum(CONTENT_TYPES),
  objective: z.string().trim().max(300).optional(),
  instructions: z.string().trim().max(1000).optional(),
  variations: z.number().int().min(1).max(3).default(1),
});
export type GenerateRequest = z.infer<typeof generateRequestSchema>;

export const refineActions = ["regenerate_caption","regenerate_hashtags","rewrite_tone","shorten","expand","improve_cta"] as const;
export const refineRequestSchema = z.object({
  businessId: z.string().min(1),
  action: z.enum(refineActions),
  caption: z.string().min(1).max(3000),
  hashtags: z.array(z.string()).max(40).default([]),
  cta: z.string().max(300).default(""),
  platform: z.enum(PLATFORMS),
  tone: z.enum(TONES).optional(),
});
export type RefineRequest = z.infer<typeof refineRequestSchema>;

/** What Gemini must return. `claims` lets the model self-report factual assertions. */
export const aiClaimSchema = z.object({
  text: z.string().min(1),
  basis: z.enum(["supplied_fact", "creative_language", "unverified"]),
});

export const aiPostSchema = z.object({
  title: z.string().min(1).max(150),
  caption: z.string().min(1).max(2200),
  hashtags: z.array(z.string().min(1)).max(30),
  cta: z.string().min(1).max(200),
  suggestedPlatform: z.enum(PLATFORMS),
  category: z.string().min(1).max(60),
  imagePrompt: z.string().max(500).optional(),
  claims: z.array(aiClaimSchema).default([]),
});
export type AiPost = z.infer<typeof aiPostSchema>;
export const aiPostListSchema = z.object({ posts: z.array(aiPostSchema).min(1).max(3) });

export type Warning = {
  code: "UNSUPPORTED_CLAIM" | "PROHIBITED_PHRASE" | "MISSING_CTA" | "TOO_MANY_HASHTAGS" | "REPEATED_PHRASE" | "LENGTH";
  severity: "high" | "medium" | "low";
  message: string;
  excerpt?: string;
};
