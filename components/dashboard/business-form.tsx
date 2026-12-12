"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { z } from "zod";
import { api } from "@/lib/utils/client-api";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";

/** Lists are edited as one-item-per-line text and converted on submit. */
const formSchema = z.object({
  name: z.string().trim().min(2, "Enter the business name"),
  description: z.string().trim().min(10, "Describe the business in at least 10 characters"),
  industry: z.string().trim().min(2, "Enter an industry"),
  websiteUrl: z.string().trim().url("Enter a full URL, like https://example.com").optional().or(z.literal("")),
  targetAudience: z.string().trim().min(3, "Who are you talking to?"),
  brandVoice: z.string().trim().min(3, "Describe how the brand sounds"),
  language: z.string().trim().min(2),
  productsServices: z.string(), keyFacts: z.string(), prohibitedPhrases: z.string(),
  brandGuidelines: z.string().optional(),
});
type Values = z.infer<typeof formSchema>;
export type BusinessDTO = { id: string; name: string; description: string; industry: string; websiteUrl: string | null; targetAudience: string; brandVoice: string; language: string; productsServices: string[]; keyFacts: string[]; prohibitedPhrases: string[]; brandGuidelines: string | null };
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export function BusinessForm({ business }: { business?: BusinessDTO }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<Values>({
    resolver: zodResolver(formSchema),
    defaultValues: business ? { ...business, websiteUrl: business.websiteUrl ?? "", brandGuidelines: business.brandGuidelines ?? "", productsServices: business.productsServices.join("\n"), keyFacts: business.keyFacts.join("\n"), prohibitedPhrases: business.prohibitedPhrases.join("\n") } : { language: "English", productsServices: "", keyFacts: "", prohibitedPhrases: "" },
  });

  async function onSubmit(v: Values) {
    setBusy(true);
    try {
      const body = { ...v, websiteUrl: v.websiteUrl || undefined, productsServices: lines(v.productsServices), keyFacts: lines(v.keyFacts), prohibitedPhrases: lines(v.prohibitedPhrases) };
      await (business ? api(`/api/business/${business.id}`, body, "PATCH") : api("/api/business", body));
      toast.success(business ? "Profile saved" : "Business created");
      router.refresh();
      if (!business) router.push("/content-studio");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business name" error={errors.name?.message}><Input {...register("name")} /></Field>
        <Field label="Industry" error={errors.industry?.message}><Input placeholder="e.g. Coffee roaster" {...register("industry")} /></Field>
      </div>
      <Field label="What does the business do?" error={errors.description?.message}><Textarea {...register("description")} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Website" error={errors.websiteUrl?.message}><Input placeholder="https://" {...register("websiteUrl")} /></Field>
        <Field label="Preferred language" error={errors.language?.message}><Input {...register("language")} /></Field>
      </div>
      <Field label="Target audience" error={errors.targetAudience?.message}><Input {...register("targetAudience")} /></Field>
      <Field label="Brand voice" error={errors.brandVoice?.message} hint="Saved as brand memory. Every generation follows it."><Textarea {...register("brandVoice")} /></Field>
      <Field label="Products and services" hint="One per line"><Textarea {...register("productsServices")} /></Field>
      <Field label="Verified business facts" hint="One per line. The AI may state only these as fact. Include real discounts, hours, awards and certifications here, and nothing it can't prove."><Textarea className="min-h-28" {...register("keyFacts")} /></Field>
      <Field label="Brand guidelines"><Textarea {...register("brandGuidelines")} /></Field>
      <Field label="Phrases to never use" hint="One per line"><Textarea {...register("prohibitedPhrases")} /></Field>
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : business ? "Save changes" : "Create business"}</Button>
    </form>
  );
}
