import type { AiPost, Warning } from "@/lib/validation/ai";

export type TrustedContext = { keyFacts: string[]; productsServices: string[]; prohibitedPhrases: string[]; description: string };

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%$ ]+/gu, " ").replace(/\s+/g, " ").trim();

/** Patterns that assert verifiable facts. If matched, the supporting evidence must exist in trusted context. */
const CLAIM_PATTERNS: { label: string; re: RegExp }[] = [
  { label: "discount", re: /\b\d{1,3}\s?%\s?(off|discount)\b|\b(discount|sale|coupon|promo code)\b/i },
  { label: "free offer", re: /\bfree (shipping|delivery|trial|gift|consultation)\b/i },
  { label: "award", re: /\b(award[- ]winning|winner of|voted|ranked)\b/i },
  { label: "certification", re: /\b(certified|accredited|iso[- ]?\d+|fda[- ]approved|organic certified)\b/i },
  { label: "guarantee", re: /\b(guarantee[sd]?|money[- ]back|warranty|risk[- ]free)\b/i },
  { label: "superlative", re: /\b(#1|number one|best[- ]selling|world'?s best|leading|top[- ]rated|only)\b/i },
  { label: "statistic", re: /\b\d[\d,.]*\+?\s?(customers|clients|users|reviews|stores|years|members)\b/i },
  { label: "price", re: /[$€£₹]\s?\d[\d,.]*/ },
];

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

/** A claim is supported if the trusted context contains its key tokens (numbers and the claim keyword). */
function isSupported(excerpt: string, label: string, trusted: string): boolean {
  const numbers = excerpt.match(/\d[\d,.]*/g) ?? [];
  const numbersOk = numbers.every((n) => trusted.includes(n.replace(/[,.]$/, "")));
  const keywordMap: Record<string, string[]> = {
    discount: ["discount", "off", "sale", "coupon", "promo"],
    "free offer": ["free"],
    award: ["award", "winner", "voted", "ranked"],
    certification: ["certif", "accredit", "iso", "fda"],
    guarantee: ["guarantee", "warranty", "money back", "risk free"],
    superlative: ["#1", "number one", "best selling", "leading", "top rated", "only"],
    statistic: [],
    price: [],
  };
  const kws = keywordMap[label] ?? [];
  const keywordOk = kws.length === 0 || kws.some((k) => trusted.includes(k));
  return numbersOk && keywordOk;
}

export function validateClaims(post: Pick<AiPost, "caption" | "cta" | "title" | "claims" | "hashtags">, ctx: TrustedContext): Warning[] {
  const warnings: Warning[] = [];
  const trusted = norm([...ctx.keyFacts, ...ctx.productsServices, ctx.description].join(" . "));
  const fullText = `${post.title}. ${post.caption}. ${post.cta}`;

  // 1) Deterministic pattern scan of the generated text
  for (const s of sentences(fullText)) {
    for (const { label, re } of CLAIM_PATTERNS) {
      if (re.test(s) && !isSupported(s, label, trusted)) {
        warnings.push({ code: "UNSUPPORTED_CLAIM", severity: "high", message: `Possible unsupported ${label} claim. It is not in your verified business facts.`, excerpt: s });
      }
    }
  }

  // 2) Model self-reported claims: "supplied_fact" must really match trusted facts; "unverified" is always flagged
  for (const c of post.claims) {
    if (c.basis === "unverified") {
      warnings.push({ code: "UNSUPPORTED_CLAIM", severity: "high", message: "The AI marked this statement as unverified.", excerpt: c.text });
    } else if (c.basis === "supplied_fact") {
      const tokens = norm(c.text).split(" ").filter((t) => t.length > 3);
      const hit = tokens.length === 0 ? 0 : tokens.filter((t) => trusted.includes(t)).length / tokens.length;
      if (hit < 0.6) {
        warnings.push({ code: "UNSUPPORTED_CLAIM", severity: "high", message: "The AI says this came from your facts, but it could not be matched to them.", excerpt: c.text });
      }
    }
  }

  // 3) Prohibited phrases (case-insensitive)
  const lowered = fullText.toLowerCase();
  for (const phrase of ctx.prohibitedPhrases.map((p) => p.trim()).filter(Boolean)) {
    if (lowered.includes(phrase.toLowerCase())) {
      warnings.push({ code: "PROHIBITED_PHRASE", severity: "high", message: `Contains a prohibited phrase: "${phrase}".`, excerpt: phrase });
    }
  }

  // 4) Basic quality checks
  if (!post.cta.trim()) warnings.push({ code: "MISSING_CTA", severity: "medium", message: "No call to action." });
  if (post.hashtags.length > 15) warnings.push({ code: "TOO_MANY_HASHTAGS", severity: "low", message: `${post.hashtags.length} hashtags is a lot. 5 to 12 usually works better.` });
  const words = norm(post.caption).split(" ");
  const trigrams = new Map<string, number>();
  for (let i = 0; i < words.length - 2; i++) {
    const t = words.slice(i, i + 3).join(" ");
    trigrams.set(t, (trigrams.get(t) ?? 0) + 1);
  }
  const repeated = [...trigrams.entries()].find(([, n]) => n > 1);
  if (repeated) warnings.push({ code: "REPEATED_PHRASE", severity: "low", message: "A phrase is repeated.", excerpt: repeated[0] });

  // de-duplicate by code+excerpt
  const seen = new Set<string>();
  return warnings.filter((w) => { const k = `${w.code}|${w.excerpt ?? w.message}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

export function qualityScore(warnings: Warning[]): number {
  const penalty = { high: 25, medium: 10, low: 4 } as const;
  return Math.max(0, 100 - warnings.reduce((n, w) => n + penalty[w.severity], 0));
}

/** Posts with any high-severity warning require explicit manual acknowledgement before approval. */
export const requiresManualReview = (warnings: Warning[]) => warnings.some((w) => w.severity === "high");

/**
 * Fresh pattern warnings + model-reported warnings saved earlier (the model's "unverified" self-reports cannot be recomputed).
 * A saved warning is kept only while its excerpt is still present in the text, so fixing the sentence clears it.
 */
export function mergeWarnings(fresh: Warning[], stored: Warning[], text: string): Warning[] {
  const have = new Set(fresh.map((w) => `${w.code}|${w.excerpt ?? w.message}`));
  const lowered = text.toLowerCase();
  const kept = stored.filter((w) => w.code === "UNSUPPORTED_CLAIM" && w.excerpt && lowered.includes(w.excerpt.toLowerCase()) && !have.has(`${w.code}|${w.excerpt}`));
  return [...fresh, ...kept];
}
