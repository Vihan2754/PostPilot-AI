"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { format } from "date-fns";
import { api } from "@/lib/utils/client-api";
import { Badge, Button, Card, Input, Select, Skeleton } from "@/components/ui/primitives";
import { ApprovalBadge, PublishBadge, platformLabel } from "./badges";

type PostRow = { id: string; title: string; caption: string; platforms: string[]; approvalStatus: string; updatedAt: string; scheduledAt: string | null; jobs: { id: string; platform: string; status: string }[] };
type Page = { items: PostRow[]; total: number; page: number; pageSize: number };

export function PostsList() {
  const [f, setF] = useState({ q: "", platform: "", approvalStatus: "", from: "", to: "", page: 1 });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value, page: 1 });
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== "" && v !== undefined).map(([k, v]) => [k, String(v)])).toString();
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ["posts", qs], queryFn: () => api<Page>(`/api/posts?${qs}`), placeholderData: (prev) => prev });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Posts</h1>
        <Link href="/posts/new"><Button><Plus className="size-4" /> New post</Button></Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2"><Search className="absolute left-3 top-2.5 size-4 text-muted" aria-hidden /><Input aria-label="Search posts" className="pl-9" placeholder="Search title or caption" value={f.q} onChange={set("q")} /></div>
        <Select aria-label="Platform" value={f.platform} onChange={set("platform")}><option value="">All platforms</option><option value="FACEBOOK">Facebook</option><option value="INSTAGRAM">Instagram</option></Select>
        <Select aria-label="Approval status" value={f.approvalStatus} onChange={set("approvalStatus")}><option value="">All statuses</option><option value="DRAFT">Draft</option><option value="PENDING_APPROVAL">Pending approval</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option></Select>
        <div className="flex gap-2"><Input aria-label="Created from" type="date" value={f.from} onChange={set("from")} /><Input aria-label="Created to" type="date" value={f.to} onChange={set("to")} /></div>
      </div>

      {isLoading && <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-24" />)}</div>}
      {isError && <Card className="p-5 text-sm">Couldn't load posts. <button className="text-brand underline" onClick={() => refetch()}>Try again</button></Card>}
      {data && data.items.length === 0 && (
        <Card className="p-10 text-center text-sm text-muted">{qs ? "No posts match these filters." : <>No posts yet. <Link className="text-brand underline" href="/content-studio">Generate one in the Content Studio</Link> or <Link className="text-brand underline" href="/posts/new">write your own</Link>.</>}</Card>
      )}
      <div className="space-y-3">
        {data?.items.map((p) => (
          <Link key={p.id} href={`/posts/${p.id}`} className="block">
            <Card className="space-y-2 p-4 transition-colors hover:border-brand/50">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-medium">{p.title}</h2><ApprovalBadge status={p.approvalStatus} />
                {p.platforms.map((pl) => <Badge key={pl}>{platformLabel(pl)}</Badge>)}
              </div>
              <p className="line-clamp-2 text-sm text-muted">{p.caption}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>Updated {format(new Date(p.updatedAt), "d MMM, HH:mm")}</span>
                {p.scheduledAt && <span>Scheduled for {format(new Date(p.scheduledAt), "d MMM, HH:mm")}</span>}
                {p.jobs.filter((j) => j.status !== "CANCELLED").map((j) => <span key={j.id} className="flex items-center gap-1">{platformLabel(j.platform)}: <PublishBadge status={j.status} /></span>)}
              </div>
            </Card>
          </Link>
        ))}
      </div>
      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted">{data.total} posts</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" disabled={f.page <= 1} onClick={() => setF({ ...f, page: f.page - 1 })}>Previous</Button>
            <span>Page {f.page} of {pages}</span>
            <Button variant="outline" disabled={f.page >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</Button>
          </div>
        </div>
      )}
    </div>
  );
}
