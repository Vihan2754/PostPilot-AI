import { getOwnedBusiness } from "./business.service";
import { GeminiGenerator, generatePosts, type TextGenerator } from "@/lib/ai/gemini";
import { buildGeneratePrompt, buildRefinePrompt, type BusinessContext } from "@/lib/ai/prompts";
import { validateClaims, qualityScore, requiresManualReview } from "@/lib/ai/claim-validator";
import type { GenerateRequest, RefineRequest, AiPost, Warning } from "@/lib/validation/ai";

export type GeneratedPost = AiPost & { warnings: Warning[]; qualityScore: number; requiresReview: boolean };

const toContext = (b: Awaited<ReturnType<typeof getOwnedBusiness>>): BusinessContext => b;

function annotate(posts: AiPost[], b: BusinessContext): GeneratedPost[] {
  return posts.map((p) => {
    const warnings = validateClaims(p, b);
    return { ...p, warnings, qualityScore: qualityScore(warnings), requiresReview: requiresManualReview(warnings) };
  });
}

export async function generateContent(userId: string, req: GenerateRequest, gen: TextGenerator = new GeminiGenerator()) {
  const b = toContext(await getOwnedBusiness(userId, req.businessId));
  return annotate(await generatePosts(gen, buildGeneratePrompt(b, req)), b);
}
export async function refineContent(userId: string, req: RefineRequest, gen: TextGenerator = new GeminiGenerator()) {
  const b = toContext(await getOwnedBusiness(userId, req.businessId));
  return annotate(await generatePosts(gen, buildRefinePrompt(b, req)), b)[0];
}
/** Re-validate manually edited text against trusted facts (no model call). */
export async function validateText(userId: string, businessId: string, post: Pick<AiPost, "title" | "caption" | "cta" | "hashtags">) {
  const b = toContext(await getOwnedBusiness(userId, businessId));
  const warnings = validateClaims({ ...post, claims: [] }, b);
  return { warnings, qualityScore: qualityScore(warnings), requiresReview: requiresManualReview(warnings) };
}
