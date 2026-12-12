"use client";
import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from "lucide-react";
import { api } from "@/lib/utils/client-api";
import { TONES, CONTENT_TYPES, PLATFORMS, type Warning, refineActions } from "@/lib/validation/ai";
import { Badge, Button, Card, Field, Input, Select, Skeleton, Textarea } from "@/components/ui/primitives";

type Result = { title: string; caption: string; hashtags: string[]; cta: string; suggestedPlatform: (typeof PLATFORMS)[number]; category: string; imagePrompt?: string; warnings: Warning[]; qualityScore: number; requiresReview: boolean };
type Refine = (typeof refineActions)[number];
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");
const REFINES: { action: Refine; text: string }[] = [
  { action: "regenerate_caption", text: "New caption" }, { action: "regenerate_hashtags", text: "New hashtags" },
  { action: "shorten", text: "Shorten" }, { action: "expand", text: "Expand" }, { action: "improve_cta", text: "Better CTA" },
];

export function Studio({ businessId, businessName, defaultAudience }: { businessId: string; businessName: string; defaultAudience: string }) {
  const [form, setForm] = useState({ topic: "", targetAudience: defaultAudience, tone: "FRIENDLY", platform: "INSTAGRAM", contentType: "PRODUCT_PROMOTION", objective: "", instructions: "", variations: 1 });
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: k === "variations" ? Number(e.target.value) : e.target.value });
  const update = (i: number, patch: Partial<Result>) => setResults((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function generate(e: React.FormEvent) {
    e.preventDefault();
    setBusy("generate");
    try { setResults(await api<Result[]>("/api/ai/generate", { businessId, ...form, objective: form.objective || undefined, instructions: form.instructions || undefined })); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Generation failed"); } finally { setBusy(null); }
  }
  async function refine(i: number, action: Refine) {
    const r = results[i]; setBusy(`${i}:${action}`);
    try { const next = await api<Result>("/api/ai/regenerate", { businessId, action, caption: r.caption, hashtags: r.hashtags, cta: r.cta, platform: form.platform, tone: form.tone }); update(i, { ...next, title: r.title }); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Could not update"); } finally { setBusy(null); }
  }
  async function recheck(i: number) {
    const r = results[i]; setBusy(`${i}:check`);
    try { const v = await api<Pick<Result, "warnings" | "qualityScore" | "requiresReview">>("/api/ai/validate", { businessId, title: r.title, caption: r.caption, cta: r.cta, hashtags: r.hashtags }); update(i, v); toast.success("Checked against your business facts"); }
    catch (err) { toast.error(err instanceof Error ? err.message : "Check failed"); } finally { setBusy(null); }
  }
  async function save(i: number) {
    const r = results[i]; setBusy(`${i}:save`);
    try {
      await api("/api/posts", { businessId, title: r.title, caption: r.caption, hashtags: r.hashtags, cta: r.cta, platforms: [form.platform], contentType: form.contentType, tone: form.tone, category: r.category, imagePrompt: r.imagePrompt, warnings: r.warnings, qualityScore: r.qualityScore });
      toast.success("Saved as draft");
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save"); } finally { setBusy(null); }
  }

  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-semibold tracking-tight">Content Studio</h1><p className="mt-1 text-sm text-muted">Writing for {businessName}. Posts only state facts from your business profile.</p></div>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <form onSubmit={generate} className="space-y-4 self-start">
          <Field label="Topic"><Textarea required minLength={3} value={form.topic} onChange={set("topic")} placeholder="What is this post about?" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Platform"><Select value={form.platform} onChange={set("platform")}>{PLATFORMS.map((p) => <option key={p} value={p}>{label(p)}</option>)}</Select></Field>
            <Field label="Tone"><Select value={form.tone} onChange={set("tone")}>{TONES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></Field>
          </div>
          <Field label="Content type"><Select value={form.contentType} onChange={set("contentType")}>{CONTENT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></Field>
          <Field label="Audience"><Input value={form.targetAudience} onChange={set("targetAudience")} /></Field>
          <Field label="Campaign objective"><Input value={form.objective} onChange={set("objective")} placeholder="e.g. drive weekend visits" /></Field>
          <Field label="Extra instructions"><Textarea value={form.instructions} onChange={set("instructions")} /></Field>
          <Field label="Variations"><Select value={form.variations} onChange={set("variations")}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</Select></Field>
          <Button type="submit" className="w-full" disabled={busy === "generate"}>{busy === "generate" ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Generate</Button>
        </form>

        <div className="space-y-4" aria-live="polite">
          {busy === "generate" && <Card className="space-y-3 p-5"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-24" /><Skeleton className="h-4 w-1/2" /></Card>}
          {!busy && results.length === 0 && <Card className="grid place-items-center p-10 text-center text-sm text-muted">Fill in a topic and generate. Drafts appear here for you to edit and check.</Card>}
          {results.map((r, i) => (
            <Card key={i} className="space-y-4 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Input aria-label="Title" className="max-w-sm font-medium" value={r.title} onChange={(e) => update(i, { title: e.target.value })} />
                <Badge tone="brand">{label(r.category)}</Badge>
                <Badge tone={r.qualityScore >= 80 ? "good" : r.qualityScore >= 50 ? "warn" : "danger"}>Quality {r.qualityScore}</Badge>
              </div>
              <Textarea aria-label="Caption" className="min-h-32" value={r.caption} onChange={(e) => update(i, { caption: e.target.value })} />
              <Field label="Hashtags"><Input value={r.hashtags.map((h) => `#${h}`).join(" ")} onChange={(e) => update(i, { hashtags: e.target.value.split(/\s+/).map((h) => h.replace(/^#/, "")).filter(Boolean) })} /></Field>
              <Field label="Call to action"><Input value={r.cta} onChange={(e) => update(i, { cta: e.target.value })} /></Field>
              {r.imagePrompt && <p className="text-xs text-muted">Image idea: {r.imagePrompt}</p>}

              {r.warnings.length > 0 ? (
                <div className="space-y-2 rounded border border-warn/40 bg-warn/10 p-3" role="status">
                  <p className="flex items-center gap-2 text-sm font-medium text-warn"><AlertTriangle className="size-4" aria-hidden /> {r.requiresReview ? "Review required before approval" : "Suggestions"}</p>
                  <ul className="space-y-1 text-sm">{r.warnings.map((w, k) => <li key={k}>{w.message}{w.excerpt && <span className="block text-xs text-muted">“{w.excerpt}”</span>}</li>)}</ul>
                </div>
              ) : <p className="flex items-center gap-2 text-sm text-good"><CheckCircle2 className="size-4" aria-hidden /> No unsupported claims found</p>}

              <div className="flex flex-wrap gap-2">
                {REFINES.map((x) => <Button key={x.action} variant="outline" disabled={!!busy} onClick={() => refine(i, x.action)}>{busy === `${i}:${x.action}` && <Loader2 className="size-4 animate-spin" />}{x.text}</Button>)}
                <Button variant="outline" disabled={!!busy} onClick={() => recheck(i)}>Check claims</Button>
                <Button disabled={!!busy} onClick={() => save(i)} className="ml-auto">Save as draft</Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
