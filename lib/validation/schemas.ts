import { z } from "zod";
import { TONES, CONTENT_TYPES, PLATFORMS } from "./ai";

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "Use at least 8 characters").max(100),
});
export const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

const list = z.array(z.string().trim().min(1).max(300)).max(50).default([]);
export const businessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(2000),
  industry: z.string().trim().min(2).max(80),
  websiteUrl: z.string().trim().url().optional().or(z.literal("").transform(() => undefined)),
  targetAudience: z.string().trim().min(3).max(500),
  brandVoice: z.string().trim().min(3).max(500),
  language: z.string().trim().min(2).max(40).default("English"),
  productsServices: list,
  keyFacts: list,
  brandGuidelines: z.string().trim().max(2000).optional(),
  prohibitedPhrases: list,
});
export const businessUpdateSchema = businessSchema.partial();

export const createPostSchema = z.object({
  businessId: z.string().min(1),
  title: z.string().trim().min(1).max(150),
  caption: z.string().trim().min(1).max(2200),
  hashtags: z.array(z.string()).max(30).default([]),
  cta: z.string().trim().max(200).default(""),
  platforms: z.array(z.enum(PLATFORMS)).min(1),
  contentType: z.enum(CONTENT_TYPES),
  tone: z.enum(TONES).optional(),
  category: z.string().max(60).optional(),
  imagePrompt: z.string().max(500).optional(),
  warnings: z.array(z.object({ code: z.string(), severity: z.enum(["high","medium","low"]), message: z.string(), excerpt: z.string().optional() })).default([]),
  qualityScore: z.number().int().min(0).max(100).optional(),
});

// ---------- Phase 2 ----------
const postStatuses = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "REJECTED"] as const;
const jobStatuses = ["QUEUED", "SCHEDULED", "PROCESSING", "PUBLISHED", "FAILED", "CANCELLED"] as const;

export const updatePostSchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  caption: z.string().trim().min(1).max(2200).optional(),
  hashtags: z.array(z.string()).max(30).optional(),
  cta: z.string().trim().max(200).optional(),
  platforms: z.array(z.enum(PLATFORMS)).min(1).optional(),
  contentType: z.enum(CONTENT_TYPES).optional(),
}).refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const listPostsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  platform: z.enum(PLATFORMS).optional(),
  approvalStatus: z.enum(postStatuses).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});
export const approveSchema = z.object({ acknowledgeWarnings: z.boolean().default(false), comment: z.string().trim().max(500).optional() });
export const rejectSchema = z.object({ reason: z.string().trim().min(3, "Give a reason so the author can fix it").max(500) });
export const scheduleSchema = z.object({ scheduledAt: z.coerce.date() });
export const listJobsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(jobStatuses).optional(),
  platform: z.enum(PLATFORMS).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(15),
});

// ---------- Phase 3 ----------
export const calendarSchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  platform: z.enum(PLATFORMS).optional(),
}).refine((v) => v.to > v.from && v.to.getTime() - v.from.getTime() <= 62 * 86_400_000, "Range must be between 0 and 62 days");
