import type { GenerateRequest, RefineRequest } from "@/lib/validation/ai";

export type BusinessContext = {
  name: string; description: string; industry: string; targetAudience: string; brandVoice: string;
  language: string; productsServices: string[]; keyFacts: string[]; brandGuidelines?: string | null; prohibitedPhrases: string[];
};

export const SYSTEM_INSTRUCTION = `You are a social media copywriter. Follow these rules strictly:
1. VERIFIED_FACTS is the only source of factual claims. Never invent discounts, prices, awards, certifications, guarantees, statistics, product specs, dates or customer numbers.
2. If the request needs a fact that is not in VERIFIED_FACTS, write around it with creative language instead of making one up.
3. Never use any phrase in PROHIBITED_PHRASES.
4. Report every factual assertion in "claims". Use basis "supplied_fact" only if it comes directly from VERIFIED_FACTS, "creative_language" for subjective marketing wording that asserts nothing checkable, and "unverified" if you are unsure.
5. Respond with JSON only, matching the requested schema. No markdown fences.`;

const ctxBlock = (b: BusinessContext) => `BUSINESS: ${b.name}
INDUSTRY: ${b.industry}
DESCRIPTION: ${b.description}
TARGET_AUDIENCE: ${b.targetAudience}
BRAND_VOICE: ${b.brandVoice}
LANGUAGE: ${b.language}
PRODUCTS_SERVICES: ${b.productsServices.join("; ") || "none provided"}
VERIFIED_FACTS: ${b.keyFacts.length ? b.keyFacts.map((f) => `- ${f}`).join("\n") : "none provided (state no specific facts)"}
BRAND_GUIDELINES: ${b.brandGuidelines || "none"}
PROHIBITED_PHRASES: ${b.prohibitedPhrases.join("; ") || "none"}`;

const SCHEMA_HINT = `Return {"posts":[{"title":string,"caption":string,"hashtags":string[] (no # needed),"cta":string,"suggestedPlatform":"FACEBOOK"|"INSTAGRAM","category":string,"imagePrompt":string,"claims":[{"text":string,"basis":"supplied_fact"|"creative_language"|"unverified"}]}]}`;

export function buildGeneratePrompt(b: BusinessContext, r: GenerateRequest): string {
  return `${ctxBlock(b)}

TASK: Write ${r.variations} distinct ${r.platform} post${r.variations > 1 ? "s" : ""}.
TOPIC: ${r.topic}
CONTENT_TYPE: ${r.contentType}
TONE: ${r.tone}
AUDIENCE: ${r.targetAudience || b.targetAudience}
OBJECTIVE: ${r.objective || "not specified"}
EXTRA_INSTRUCTIONS: ${r.instructions || "none"}
${SCHEMA_HINT}`;
}

const ACTION_TEXT: Record<RefineRequest["action"], string> = {
  regenerate_caption: "Write a fresh caption with the same message but different wording.",
  regenerate_hashtags: "Keep the caption and CTA unchanged. Replace the hashtags with a better set of 5 to 10.",
  rewrite_tone: "Rewrite the caption in the requested tone. Keep the facts the same.",
  shorten: "Shorten the caption by about 40% while keeping the key message.",
  expand: "Expand the caption by about 50% with more creative detail. Add no new facts.",
  improve_cta: "Keep the caption. Write a stronger, more specific call to action.",
};

export function buildRefinePrompt(b: BusinessContext, r: RefineRequest): string {
  return `${ctxBlock(b)}

TASK: ${ACTION_TEXT[r.action]}
PLATFORM: ${r.platform}
${r.tone ? `TONE: ${r.tone}` : ""}
CURRENT_CAPTION: ${r.caption}
CURRENT_HASHTAGS: ${r.hashtags.join(" ")}
CURRENT_CTA: ${r.cta}
${SCHEMA_HINT} Return exactly one post.`;
}
