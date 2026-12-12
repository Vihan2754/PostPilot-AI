"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { AlertTriangle, CalendarClock, Check, Copy, RotateCcw, Send, Trash2, X, Info } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/utils/client-api";
import type { Warning } from "@/lib/validation/ai";
import { Button, Card, Field, Skeleton, Textarea, Input } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/confirm";
import { ApprovalBadge, PublishBadge, platformLabel } from "./badges";
import { PostEditor, type EditablePost } from "./post-editor";

type Log = { id: string; attempt: number; success: boolean; message: string; createdAt: string };
type Job = { id: string; platform: string; status: string; scheduledFor: string | null; startedAt: string | null; completedAt: string | null; attempts: number; lastError: string | null; providerResponse: unknown; idempotencyKey: string; logs: Log[] };
type Approval = { id: string; action: string; previousStatus: string; newStatus: string; comment: string | null; createdAt: string; user: { name: string } };
type Post = EditablePost & { approvalStatus: string; scheduledAt: string | null; warnings: Warning[]; qualityScore: number | null; jobs: Job[]; approvals: Approval[]; updatedAt: string };

const LIVE = ["QUEUED", "SCHEDULED", "PROCESSING"];
const fmt = (d: string | null) => (d ? format(new Date(d), "d MMM yyyy, HH:mm:ss") : "–");
type Dialog = null | "publish" | "delete" | "cancel";

export function PostDetail({ id, scheduleDate }: { id: string; scheduleDate?: string }) {
  const router = useRouter(); const qc = useQueryClient();
  const { data: post, isLoading, isError, refetch } = useQuery({
    queryKey: ["post", id], queryFn: () => api<Post>(`/api/posts/${id}`),
    refetchInterval: (q) => (q.state.data?.jobs.some((j) => LIVE.includes(j.status)) ? 4000 : false), // live status while the worker runs
  });
  const [ack, setAck] = useState(false);
  const [reason, setReason] = useState("");
  const [when, setWhen] = useState(scheduleDate ? `${scheduleDate}T09:00` : "");
  const [dialog, setDialog] = useState<Dialog>(null);

  const act = useMutation({
    mutationFn: ({ path, body, method }: { path: string; body?: unknown; method?: string; ok: string }) => api(`/api/posts/${id}${path}`, body ?? {}, method ?? "POST"),
    onSuccess: (_d, v) => { toast.success(v.ok); void qc.invalidateQueries({ queryKey: ["post", id] }); void qc.invalidateQueries({ queryKey: ["posts"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Something went wrong"),
  });
  const run = (path: string, ok: string, body?: unknown) => act.mutate({ path, ok, body });

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-1/2" /><Skeleton className="h-64" /></div>;
  if (isError || !post) return <Card className="p-5 text-sm">This post doesn't exist or you don't have access. <button className="text-brand underline" onClick={() => refetch()}>Retry</button></Card>;

  const needsReview = post.warnings.some((w) => w.severity === "high");
  const live = post.jobs.filter((j) => LIVE.includes(j.status));
  const hasPublished = post.jobs.some((j) => j.status === "PUBLISHED");
  const hasFailed = post.jobs.some((j) => j.status === "FAILED");
  const busy = act.isPending;
  const minLocal = format(new Date(Date.now() + 60_000), "yyyy-MM-dd'T'HH:mm");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{post.title}</h1>
        <ApprovalBadge status={post.approvalStatus} />
        <div className="ml-auto flex gap-2">
          <Button variant="outline" disabled={busy} onClick={async () => { const d = await api<{ id: string }>(`/api/posts/${id}/duplicate`, {}); toast.success("Duplicated as a new draft"); router.push(`/posts/${d.id}`); }}><Copy className="size-4" /> Duplicate</Button>
          <Button variant="outline" disabled={busy} onClick={() => setDialog("delete")}><Trash2 className="size-4" /> Delete</Button>
        </div>
      </div>

      <p className="flex items-start gap-2 rounded border border-line bg-surface p-3 text-sm text-muted"><Info className="mt-0.5 size-4 shrink-0" aria-hidden /> Publishing is simulated. Connected accounts are demo accounts, and nothing is posted to Facebook or Instagram.</p>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="p-5"><PostEditor post={post} locked={hasPublished || live.some((j) => j.status === "PROCESSING")} willResetApproval={post.approvalStatus !== "DRAFT"} /></Card>

        <div className="space-y-4">
          {post.warnings.length > 0 ? (
            <Card className="space-y-2 border-warn/40 bg-warn/10 p-4">
              <p className="flex items-center gap-2 text-sm font-medium text-warn"><AlertTriangle className="size-4" aria-hidden /> {needsReview ? "Claims need your review" : "Suggestions"}{post.qualityScore != null && ` · quality ${post.qualityScore}`}</p>
              <ul className="space-y-1.5 text-sm">{post.warnings.map((w, i) => <li key={i}>{w.message}{w.excerpt && <span className="block text-xs text-muted">“{w.excerpt}”</span>}</li>)}</ul>
            </Card>
          ) : <Card className="p-4 text-sm text-good">No unsupported claims found.</Card>}

          <Card className="space-y-3 p-4" aria-live="polite">
            <h2 className="text-sm font-semibold">Actions</h2>
            {(post.approvalStatus === "DRAFT" || post.approvalStatus === "REJECTED") && <Button className="w-full" disabled={busy} onClick={() => run("/submit", "Submitted for approval")}>Submit for approval</Button>}

            {post.approvalStatus === "PENDING_APPROVAL" && (
              <div className="space-y-3">
                {needsReview && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I checked the flagged claims and they are true for this business.</label>}
                <Button className="w-full" disabled={busy || (needsReview && !ack)} onClick={() => run("/approve", "Approved", { acknowledgeWarnings: ack })}><Check className="size-4" /> Approve</Button>
                <Field label="Reject with a reason"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What should change?" /></Field>
                <Button variant="outline" className="w-full" disabled={busy || reason.trim().length < 3} onClick={() => run("/reject", "Rejected", { reason })}><X className="size-4" /> Reject</Button>
              </div>
            )}

            {post.approvalStatus === "APPROVED" && (
              <div className="space-y-3">
                <Button className="w-full" disabled={busy || live.length > 0 || hasPublished} onClick={() => setDialog("publish")}><Send className="size-4" /> Publish now</Button>
                <Field label="Schedule for" hint="Your local time"><Input type="datetime-local" min={minLocal} value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
                <Button variant="outline" className="w-full" disabled={busy || !when || hasPublished || post.jobs.some((j) => ["QUEUED", "PROCESSING"].includes(j.status))} onClick={() => run("/schedule", post.scheduledAt ? "Rescheduled" : "Scheduled", { scheduledAt: new Date(when).toISOString() })}><CalendarClock className="size-4" /> {post.scheduledAt && live.length ? "Reschedule" : "Schedule"}</Button>
              </div>
            )}
            {live.some((j) => ["QUEUED", "SCHEDULED"].includes(j.status)) && <Button variant="outline" className="w-full" disabled={busy} onClick={() => setDialog("cancel")}>Cancel scheduled jobs</Button>}
            {hasFailed && <Button variant="outline" className="w-full" disabled={busy} onClick={() => run("/retry", "Retry queued")}><RotateCcw className="size-4" /> Retry failed jobs</Button>}
          </Card>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Publishing jobs</h2>
        {post.jobs.length === 0 && <Card className="p-5 text-sm text-muted">Nothing has been queued yet. Approve the post, then publish or schedule it.</Card>}
        {post.jobs.map((j) => (
          <Card key={j.id} className="space-y-2 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2"><strong>{platformLabel(j.platform)}</strong><PublishBadge status={j.status} /><span className="text-xs text-muted">Job {j.id}</span></div>
            <dl className="grid gap-x-6 gap-y-1 text-xs text-muted sm:grid-cols-2">
              <div>Scheduled for: {fmt(j.scheduledFor)}</div><div>Attempts: {j.attempts}</div>
              <div>Started: {fmt(j.startedAt)}</div><div>Completed: {fmt(j.completedAt)}</div>
            </dl>
            {j.lastError && <p className="text-xs text-danger">Last error: {j.lastError}</p>}
            {j.logs.length > 0 && <ul className="space-y-0.5 text-xs">{j.logs.map((l) => <li key={l.id} className={l.success ? "text-good" : "text-danger"}>Attempt {l.attempt} · {fmt(l.createdAt)} · {l.message}</li>)}</ul>}
            {j.providerResponse != null && <details className="text-xs"><summary className="cursor-pointer text-muted">Provider response</summary><pre className="mt-1 overflow-x-auto rounded bg-bg p-2">{JSON.stringify(j.providerResponse, null, 2)}</pre></details>}
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Approval history</h2>
        {post.approvals.length === 0 ? <p className="text-sm text-muted">No approval activity yet.</p> : (
          <ul className="space-y-2 text-sm">{post.approvals.map((a) => (
            <li key={a.id} className="rounded border border-line bg-surface p-3"><span className="font-medium">{a.user.name}</span> · {a.action} · {a.previousStatus.toLowerCase().replace(/_/g, " ")} → {a.newStatus.toLowerCase().replace(/_/g, " ")} <span className="text-xs text-muted">· {fmt(a.createdAt)}</span>{a.comment && <p className="mt-1 text-muted">“{a.comment}”</p>}</li>
          ))}</ul>
        )}
      </section>

      <ConfirmDialog open={dialog === "publish"} title="Publish now?" body={`This queues a simulated publish to ${post.platforms.map(platformLabel).join(" and ")}. Nothing is posted to a real account.`} confirmLabel="Publish" onCancel={() => setDialog(null)} onConfirm={() => { setDialog(null); run("/publish", "Queued for publishing"); }} />
      <ConfirmDialog open={dialog === "cancel"} title="Cancel scheduled jobs?" body="The post stays approved. You can schedule or publish it again later." confirmLabel="Cancel jobs" onCancel={() => setDialog(null)} onConfirm={() => { setDialog(null); run("/cancel", "Cancelled"); }} />
      <ConfirmDialog open={dialog === "delete"} danger title="Delete this post?" body="The post, its history and its jobs are removed permanently." confirmLabel="Delete" onCancel={() => setDialog(null)} onConfirm={async () => { setDialog(null); try { await api(`/api/posts/${id}`, undefined, "DELETE"); toast.success("Deleted"); await qc.invalidateQueries({ queryKey: ["posts"] }); router.push("/posts"); } catch (e) { toast.error(e instanceof Error ? e.message : "Could not delete"); } }} />
    </div>
  );
}
