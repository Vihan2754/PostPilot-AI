import { GoogleGenAI } from "@google/genai";
import { aiPostListSchema, type AiPost } from "@/lib/validation/ai";
import { SYSTEM_INSTRUCTION } from "./prompts";

export class AiError extends Error {
  constructor(message: string, public code: "AI_UNAVAILABLE" | "AI_INVALID_OUTPUT", public status = 502) { super(message); }
}

/** Minimal surface we need, so tests can inject a fake. */
export interface TextGenerator { generate(prompt: string): Promise<string>; }

export class GeminiGenerator implements TextGenerator {
  private client: GoogleGenAI;
  constructor(apiKey = process.env.GEMINI_API_KEY, private model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash") {
    if (!apiKey) throw new AiError("GEMINI_API_KEY is not configured.", "AI_UNAVAILABLE", 503);
    this.client = new GoogleGenAI({ apiKey });
  }
  async generate(prompt: string): Promise<string> {
    try {
      const res = await this.client.models.generateContent({
        model: this.model,
        contents: prompt,
        config: { systemInstruction: SYSTEM_INSTRUCTION, responseMimeType: "application/json", temperature: 0.8 },
      });
      return res.text ?? "";
    } catch (e) {
      console.error("[gemini] request failed", e instanceof Error ? e.message : e);
      throw new AiError("The AI service is unavailable. Try again shortly.", "AI_UNAVAILABLE");
    }
  }
}

const stripFences = (s: string) => s.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();

/** Calls the model, parses JSON, validates with Zod. Retries once with a corrective prompt on invalid output. */
export async function generatePosts(gen: TextGenerator, prompt: string): Promise<AiPost[]> {
  let lastIssue = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await gen.generate(attempt === 0 ? prompt : `${prompt}\n\nYour previous reply was invalid (${lastIssue}). Return only valid JSON matching the schema.`);
    try {
      const parsed = aiPostListSchema.safeParse(JSON.parse(stripFences(text)));
      if (parsed.success) return parsed.data.posts.map((p) => ({ ...p, hashtags: p.hashtags.map((h) => h.replace(/^#/, "")) }));
      lastIssue = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch {
      lastIssue = "not parseable as JSON";
    }
  }
  throw new AiError("The AI returned an invalid response. Please try again.", "AI_INVALID_OUTPUT");
}
