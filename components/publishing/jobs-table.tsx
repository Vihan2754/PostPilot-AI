"use client";
import { Fragment, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronDown, ChevronRight, RotateCcw, Search } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/utils/client-api";
import { Button, Card, Input, Select, Skeleton } from "@/components/ui/primitives";
import { PublishBadge, platformLabel } from "@/components/posts/badges";

type Row = { id: string; platform: string; status: string; attempts: number; scheduledFor: string | null; lastError: string | null; createdAt: string; post: { id: string; title: string } };
type Page = { items: Row[]; total: number; page: number; pageSize: number };
type Detail = Row & { idempotencyKey: string; startedAt: string | null; completedAt: string | null; providerResponse: unknown; logs: { id: string; attempt: number; success: boolean; message: string; createdAt: string }[] };
const fmt = (d: string | null) => (d ? format(new Date(d), "d MMM yyyy, HH:mm:ss") : "–");
const STATUSES = ["QUEUED", "SCHEDULED", "PROCESSING", "PUBLISHED", "FAILED", "CANCELLED"];

function JobDetail({ id }: { id: string }) {
  const { data: j, isLoading } = useQuery({ queryKey: ["job", id], queryFn: () => api<Detail>(`/api/jobs/${id}`), refetchInterval: (q) => (["QUEUED", "SCHEDULED", "PROCESSING"].includes(q.state.data?.status ?? "") ? 4000 : false) });
  if (isLoading || !j) return <Skeleton className="h-24" />;
  return (
    <div className="space-y-3 text-xs">
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <div><span className="text-muted">Job ID:</span> {j.id}</div><div><span className="text-muted">Post:</span> <Link className="text-brand underline" href={`/posts/${j.post.id}`}>{j.post.title}</Link></div>
        <div><span className="text-muted">Idempotency key:</span> {j.idempotencyKey}</div><div><span className="text-muted">Attempts:</span> {j.attempts}</div>
        <div><span className="text-muted">Scheduled for:</span> {fmt(j.scheduledFor)}</div><div><span className="text-muted">Started:</span> {fmt(j.startedAt)}</div>
        <div><span className="text-muted">Completed:</span> {fmt(j.completedAt)}</div>
      </dl>
      {j.lastError && <p className="text-danger">Last error: {j.lastError}</p>}
      <div><p className="mb-1 font-medium">Attempt history</p>{j.logs.length === 0 ? <p className="text-muted">No attempts yet.</p> : <ul className="space-y-0.5">{j.logs.map((l) => <li key={l.id} className={l.success ? "text-good" : "text-danger"}>Attempt {l.attempt} · {fmt(l.createdAt)} · {l.message}</li>)}</ul>}</div>
      {j.providerResponse != null && <details><summary className="cursor-pointer text-muted">Provider response</summary><pre className="mt-1 overflow-x-auto rounded bg-bg p-2">{JSON.stringify(j.providerResponse, null, 2)}</pre></details>}
    </div>
  );
}

export function JobsTable() {
  const qc = useQueryClient();
  const [f, setF] = useState({ q: "", status: "", platform: "", page: 1 });
  const [open, setOpen] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value, page: 1 });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "").map(([k, v]) => [k, String(v)])).toString();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["jobs", qs], queryFn: () => api<Page>(`/api/jobs?${qs}`), refetchInterval: 5000, placeholderData: (p) => p });
  const retry = useMutation({
    mutationFn: (id: string) => api(`/api/jobs/${id}/retry`, {}),
    onSuccess: () => { toast.success("Retry queued"); void qc.invalidateQueries({ queryKey: ["jobs"] }); void qc.invalidateQueries({ queryKey: ["job"] }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not retry"),
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <div><h1 className="text-2xl font-semibold tracking-tight">Publishing activity</h1><p className="mt-1 text-sm text-muted">Every publishing job, with attempts and errors. Updates automatically. Publishing is simulated.</p></div>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="relative sm:col-span-2"><Search className="absolute left-3 top-2.5 size-4 text-muted" aria-hidden /><Input aria-label="Search by post" className="pl-9" placeholder="Search by post title or caption" value={f.q} onChange={set("q")} /></div>
        <Select aria-label="Status" value={f.status} onChange={set("status")}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s} value={s}>{s.charAt(0) + s.slice(1).toLowerCase()}</option>)}</Select>
        <Select aria-label="Platform" value={f.platform} onChange={set("platform")}><option value="">All platforms</option><option value="FACEBOOK">Facebook</option><option value="INSTAGRAM">Instagram</option></Select>
      </div>

      {isLoading && <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</div>}
      {isError && <Card className="p-4 text-sm">Couldn't load jobs. <button className="text-brand underline" onClick={() => refetch()}>Try again</button></Card>}
      {data && data.items.length === 0 && <Card className="p-10 text-center text-sm text-muted">{qs ? "No jobs match these filters." : "No publishing jobs yet. Approve a post and publish or schedule it."}</Card>}
      {data && data.items.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-line text-xs text-muted"><tr><th className="w-8 p-3"><span className="sr-only">Details</span></th><th className="p-3">Post</th><th className="p-3">Platform</th><th className="p-3">Status</th><th className="p-3">Attempts</th><th className="p-3">When</th><th className="p-3 text-right">Action</th></tr></thead>
            <tbody>
              {data.items.map((j) => (
                <Fragment key={j.id}>
                  <tr className="border-b border-line last:border-0">
                    <td className="p-3"><button aria-expanded={open === j.id} aria-label={`Details for ${j.post.title}`} onClick={() => setOpen(open === j.id ? null : j.id)}>{open === j.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}</button></td>
                    <td className="max-w-56 p-3"><Link className="block truncate font-medium hover:text-brand" href={`/posts/${j.post.id}`}>{j.post.title}</Link>{j.lastError && <span className="block truncate text-xs text-danger">{j.lastError}</span>}</td>
                    <td className="p-3">{platformLabel(j.platform)}</td><td className="p-3"><PublishBadge status={j.status} /></td><td className="p-3">{j.attempts}</td>
                    <td className="p-3 text-xs text-muted">{fmt(j.scheduledFor ?? j.createdAt)}</td>
                    <td className="p-3 text-right">{j.status === "FAILED" && <Button variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(j.id)}><RotateCcw className="size-4" /> Retry</Button>}</td>
                  </tr>
                  {open === j.id && <tr className="border-b border-line bg-bg/50"><td colSpan={7} className="p-4"><JobDetail id={j.id} /></td></tr>}
                </Fragment>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-sm"><span className="text-muted">{data.total} jobs</span>
          <div className="flex items-center gap-2"><Button variant="outline" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>Previous</Button><span>Page {f.page} of {pages}</span><Button variant="outline" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</Button></div></div>
      )}
    </div>
  );
}
