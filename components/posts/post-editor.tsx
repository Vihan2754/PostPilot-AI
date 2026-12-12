"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/utils/client-api";
import { CONTENT_TYPES, PLATFORMS } from "@/lib/validation/ai";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { platformLabel } from "./badges";

export type EditablePost = { id: string; title: string; caption: string; hashtags: string[]; cta: string; platforms: string[]; contentType: string };
const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

/** Create when `post` is undefined, otherwise edit. Editing an approved post sends it back to draft (the API enforces this). */
export function PostEditor({ businessId, post, locked, willResetApproval, scheduleDate }: { businessId?: string; post?: EditablePost; locked?: boolean; willResetApproval?: boolean; scheduleDate?: string }) {
  const router = useRouter(); const qc = useQueryClient();
  const [v, setV] = useState({ title: post?.title ?? "", caption: post?.caption ?? "", hashtags: (post?.hashtags ?? []).map((h) => `#${h}`).join(" "), cta: post?.cta ?? "", platforms: post?.platforms ?? ["INSTAGRAM"], contentType: post?.contentType ?? "BRAND_AWARENESS" });
  const [busy, setBusy] = useState(false);
  const toggle = (p: string) => setV({ ...v, platforms: v.platforms.includes(p) ? v.platforms.filter((x) => x !== p) : [...v.platforms, p] });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (v.platforms.length === 0) return toast.error("Choose at least one platform");
    setBusy(true);
    const body = { title: v.title, caption: v.caption, cta: v.cta, platforms: v.platforms, contentType: v.contentType, hashtags: v.hashtags.split(/\s+/).map((h) => h.replace(/^#/, "")).filter(Boolean) };
    try {
      if (post) { await api(`/api/posts/${post.id}`, body, "PATCH"); toast.success(willResetApproval ? "Saved. The post is a draft again and needs a new approval." : "Changes saved"); await qc.invalidateQueries({ queryKey: ["post", post.id] }); }
      else { const created = await api<{ id: string }>("/api/posts", { ...body, businessId }); toast.success("Draft created"); router.push(`/posts/${created.id}${scheduleDate ? `?schedule=${scheduleDate}` : ""}`); }
    } catch (err) { toast.error(err instanceof Error ? err.message : "Could not save"); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="Title"><Input required disabled={locked} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
      <Field label="Caption"><Textarea required disabled={locked} className="min-h-36" value={v.caption} onChange={(e) => setV({ ...v, caption: e.target.value })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hashtags" hint="Separate with spaces"><Input disabled={locked} value={v.hashtags} onChange={(e) => setV({ ...v, hashtags: e.target.value })} /></Field>
        <Field label="Call to action"><Input disabled={locked} value={v.cta} onChange={(e) => setV({ ...v, cta: e.target.value })} /></Field>
      </div>
      <Field label="Content type"><Select disabled={locked} value={v.contentType} onChange={(e) => setV({ ...v, contentType: e.target.value })}>{CONTENT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></Field>
      <fieldset className="space-y-2"><legend className="text-sm font-medium">Platforms</legend>
        <div className="flex gap-4">{PLATFORMS.map((p) => <label key={p} className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={locked} checked={v.platforms.includes(p)} onChange={() => toggle(p)} /> {platformLabel(p)}</label>)}</div>
      </fieldset>
      {willResetApproval && !locked && <p className="text-sm text-warn">Saving changes sends this post back to draft. It must be approved again before it can publish.</p>}
      {!locked && <Button type="submit" disabled={busy}>{busy ? "Saving…" : post ? "Save changes" : "Create draft"}</Button>}
    </form>
  );
}
